using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public class AiMatchmakerService
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp"
    };

    private readonly TutorPlatformDbContext _db;
    private readonly AiGeminiService _gemini;
    private readonly CloudinaryStorageService _storage;
    private readonly ILogger<AiMatchmakerService> _logger;

    public AiMatchmakerService(
        TutorPlatformDbContext db,
        AiGeminiService gemini,
        CloudinaryStorageService storage,
        ILogger<AiMatchmakerService> logger)
    {
        _db = db;
        _gemini = gemini;
        _storage = storage;
        _logger = logger;
    }

    // Backward-compatible overload for callers that still send only one file.
    // The new diagnose flow still requires a separate problem and solution image.
    public Task<DiagnosisResultDto> DiagnoseHomeworkAsync(
        int studentId,
        IFormFile? file,
        string? studentNote,
        CancellationToken ct = default)
    {
        return DiagnoseHomeworkAsync(studentId, file, null, studentNote, ct);
    }

    public async Task<DiagnosisResultDto> DiagnoseHomeworkAsync(
        int studentId,
        IFormFile? problemFile,
        IFormFile? solutionFile,
        string? studentNote,
        CancellationToken ct = default)
    {
        if (problemFile == null || problemFile.Length == 0)
            throw new ArgumentException("Vui lòng chọn ảnh đề bài.");
        if (solutionFile == null || solutionFile.Length == 0)
            throw new ArgumentException("Vui lòng chọn ảnh bài giải của học viên.");

        ValidateImage(problemFile, "đề bài");
        ValidateImage(solutionFile, "bài giải của học viên");

        // 1. Đọc bytes ảnh và lưu lên Cloudinary (hoặc fallback local nếu chưa cấu hình)
        var problemBytes = await ReadFileBytesAsync(problemFile, ct);
        var solutionBytes = await ReadFileBytesAsync(solutionFile, ct);
        var problemUrl = await SaveDiagnosisImageAsync(problemBytes, problemFile, studentId, "problem", ct);
        var solutionUrl = await SaveDiagnosisImageAsync(solutionBytes, solutionFile, studentId, "solution", ct);

        // 2. Gọi AI Gemini chẩn đoán
        var problemMime = GetSafeMime(problemFile);
        var solutionMime = GetSafeMime(solutionFile);
        var aiOutput = await _gemini.DiagnoseHomeworkImagesAsync(
            problemBytes,
            problemMime,
            solutionBytes,
            solutionMime,
            studentNote,
            ct);
        if (aiOutput == null)
            throw new InvalidOperationException("Gemini không đọc rõ nội dung hai ảnh. Vui lòng chụp lại đề bài và bài giải cho rõ.");

        // 3. Khớp SubjectId & TopicId
        var subject = await FindMatchingSubjectAsync(aiOutput.SubjectName, ct);
        int? subjectId = subject?.SubjectId;

        var topic = await FindOrCreateTopicAsync(subjectId, aiOutput.TopicName, aiOutput.TopicCode, aiOutput.GradeLevel, ct);
        int? topicId = topic?.TopicId;

        // 4. Lưu bản ghi KnowledgeGapDiagnoses
        var diagnosis = new KnowledgeGapDiagnosis
        {
            StudentId = studentId,
            SubjectId = subjectId,
            TopicId = topicId,
            ImageUrl = problemUrl,
            OcrText = aiOutput.OcrText,
            AiSummary = aiOutput.AiSummary,
            GapDetail = aiOutput.GapDetail,
            GradeLevel = aiOutput.GradeLevel,
            Status = "Done",
            RawAiJson = JsonSerializer.Serialize(aiOutput),
            CreatedAt = DateTime.UtcNow
        };

        _db.KnowledgeGapDiagnoses.Add(diagnosis);
        await _db.SaveChangesAsync(ct);

        // 5. Chạy thuật toán Smart Matching tìm Top 3 gia sư
        var topTutors = await FindTop3MatchingTutorsAsync(diagnosis, subjectId, aiOutput, ct);

        // Lưu TutorMatchSuggestions
        foreach (var sug in topTutors)
        {
            _db.TutorMatchSuggestions.Add(new TutorMatchSuggestion
            {
                DiagnosisId = diagnosis.DiagnosisId,
                TutorId = sug.TutorId,
                RankNo = sug.RankNo,
                MatchScore = sug.MatchScore,
                Reason = sug.Reason,
                CreatedAt = DateTime.UtcNow
            });
        }
        await _db.SaveChangesAsync(ct);

        return new DiagnosisResultDto
        {
            DiagnosisId = diagnosis.DiagnosisId,
            ImageUrl = problemUrl,
            ProblemImageUrl = problemUrl,
            StudentSolutionImageUrl = solutionUrl,
            SubjectName = subject?.SubjectName ?? aiOutput.SubjectName,
            GradeLevel = aiOutput.GradeLevel,
            TopicName = topic?.TopicName ?? aiOutput.TopicName,
            TopicCode = topic?.TopicCode ?? aiOutput.TopicCode,
            Severity = string.IsNullOrWhiteSpace(aiOutput.Severity) ? "Moderate" : aiOutput.Severity,
            OcrText = aiOutput.OcrText,
            ProblemText = aiOutput.ProblemText,
            StudentSolutionText = aiOutput.StudentSolutionText,
            CorrectSteps = aiOutput.CorrectSteps,
            IncorrectOrIncompleteSteps = aiOutput.IncorrectOrIncompleteSteps,
            ErrorCause = aiOutput.ErrorCause,
            AiSummary = aiOutput.AiSummary,
            GapDetail = aiOutput.GapDetail,
            StudentMistake = aiOutput.StudentMistake,
            StudyPlan = aiOutput.StudyPlan,
            Status = "Done",
            CreatedAt = diagnosis.CreatedAt,
            SuggestedTutors = topTutors
        };
    }

    public async Task<List<DiagnosisResultDto>> GetMyDiagnosesAsync(int studentId, CancellationToken ct = default)
    {
        var list = await _db.KnowledgeGapDiagnoses
            .Include(d => d.Subject)
            .Include(d => d.Topic)
            .Include(d => d.TutorMatchSuggestions)
                .ThenInclude(s => s.Tutor)
                    .ThenInclude(t => t.Tutor)
            .Include(d => d.TutorMatchSuggestions)
                .ThenInclude(s => s.Tutor)
                    .ThenInclude(t => t.TutorSubjects)
                        .ThenInclude(ts => ts.Subject)
            .Where(d => d.StudentId == studentId)
            .OrderByDescending(d => d.CreatedAt)
            .Take(20)
            .ToListAsync(ct);

        return list.Select(MapDiagnosisDto).ToList();
    }

    public async Task<DiagnosisResultDto?> GetDiagnosisByIdAsync(int diagnosisId, CancellationToken ct = default)
    {
        var item = await _db.KnowledgeGapDiagnoses
            .Include(d => d.Subject)
            .Include(d => d.Topic)
            .Include(d => d.TutorMatchSuggestions)
                .ThenInclude(s => s.Tutor)
                    .ThenInclude(t => t.Tutor)
            .Include(d => d.TutorMatchSuggestions)
                .ThenInclude(s => s.Tutor)
                    .ThenInclude(t => t.TutorSubjects)
                        .ThenInclude(ts => ts.Subject)
            .FirstOrDefaultAsync(d => d.DiagnosisId == diagnosisId, ct);

        return item == null ? null : MapDiagnosisDto(item);
    }

    public async Task<NaturalSearchResultDto> SearchNaturalAsync(
        int? userId,
        NaturalSearchRequestDto request,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Prompt))
            throw new ArgumentException("Vui lòng nhập câu tìm kiếm.");

        var prompt = request.Prompt.Trim();
        GeminiNaturalSearchOutput? parsed = null;
        try
        {
            parsed = await _gemini.ParseNaturalSearchQueryAsync(prompt, ct);
        }
        catch
        {
            parsed = null;
        }
        parsed ??= FallbackParseNaturalSearchQuery(prompt);

        // Lưu lịch sử NaturalSearchQueries
        int? subId = null;
        var matchingSubIds = new List<int>();
        if (parsed?.SubjectName != null)
        {
            matchingSubIds = await FindMatchingSubjectIdsAsync(parsed.SubjectName, ct);
            subId = matchingSubIds.FirstOrDefault();
            if (subId == 0) subId = null;
        }

        var log = new NaturalSearchQuery
        {
            UserId = userId,
            PromptText = Truncate(prompt, 1000) ?? "",
            ParsedJson = parsed != null ? JsonSerializer.Serialize(parsed) : null,
            SubjectId = subId,
            GradeLevel = Truncate(parsed?.GradeLevel, 50),
            Gender = Truncate(parsed?.Gender, 10),
            TeachingMode = Truncate(parsed?.TeachingMode, 20),
            PreferredDays = parsed?.PreferredDays != null ? Truncate(string.Join(",", parsed.PreferredDays), 50) : null,
            PreferredTime = Truncate(parsed?.PreferredTime, 50),
            MinPrice = parsed?.MinPrice,
            MaxPrice = parsed?.MaxPrice,
            CreatedAt = DateTime.UtcNow
        };
        try
        {
            _db.NaturalSearchQueries.Add(log);
            await _db.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            _db.Entry(log).State = EntityState.Detached;
            _logger.LogWarning(ex, "Không thể lưu lịch sử tìm kiếm tự nhiên.");
        }

        // Query database gia sư theo filter
        var candidatesQuery = _db.TutorProfiles
            .Include(t => t.Tutor)
            .Include(t => t.TutorSubjects)
                .ThenInclude(ts => ts.Subject)
            .Where(t => t.IsPublished && t.Tutor.Status == "Active");

        if (matchingSubIds.Any())
        {
            candidatesQuery = candidatesQuery.Where(t => t.TutorSubjects.Any(ts => matchingSubIds.Contains(ts.SubjectId)));
        }

        if (!string.IsNullOrWhiteSpace(parsed?.Gender))
        {
            var g = parsed.Gender.Trim().ToLower();
            if (g == "female")
                candidatesQuery = candidatesQuery.Where(t => t.Tutor.Gender == "Female" || t.Tutor.Gender == "Nữ");
            else if (g == "male")
                candidatesQuery = candidatesQuery.Where(t => t.Tutor.Gender == "Male" || t.Tutor.Gender == "Nam");
        }

        if (!string.IsNullOrWhiteSpace(parsed?.TeachingMode) && parsed.TeachingMode != "Both")
        {
            candidatesQuery = candidatesQuery.Where(t => t.TeachingMode == parsed.TeachingMode || t.TeachingMode == "Both");
        }

        if (parsed?.MaxPrice > 0)
        {
            candidatesQuery = candidatesQuery.Where(t => t.HourlyRateMin <= parsed.MaxPrice.Value);
        }

        var candidateList = await candidatesQuery.Take(15).ToListAsync(ct);

        // Nếu lọc quá chặt dẫn đến 0 kết quả, nới lỏng học phí và hình thức học để tìm gia sư gần khớp nhất
        if (!candidateList.Any() && matchingSubIds.Any())
        {
            var fallbackQuery = _db.TutorProfiles
                .Include(t => t.Tutor)
                .Include(t => t.TutorSubjects)
                    .ThenInclude(ts => ts.Subject)
                .Where(t => t.IsPublished && t.Tutor.Status == "Active" && t.TutorSubjects.Any(ts => matchingSubIds.Contains(ts.SubjectId)));

            if (!string.IsNullOrWhiteSpace(parsed?.Gender))
            {
                var g = parsed.Gender.Trim().ToLower();
                if (g == "female")
                    fallbackQuery = fallbackQuery.Where(t => t.Tutor.Gender == "Female" || t.Tutor.Gender == "Nữ");
                else if (g == "male")
                    fallbackQuery = fallbackQuery.Where(t => t.Tutor.Gender == "Male" || t.Tutor.Gender == "Nam");
            }

            candidateList = await fallbackQuery.Take(10).ToListAsync(ct);
        }

        // Tính điểm độ khớp cho từng gia sư
        var scoredList = new List<TutorSuggestionItemDto>();
        byte rank = 1;
        foreach (var t in candidateList)
        {
            decimal score = 80m;
            var reasons = new List<string>();

            if (subId.HasValue)
            {
                score += 10m;
                reasons.Add($"Dạy chuyên sâu môn {parsed?.SubjectName}");
            }

            if (t.AverageRating >= 4.8m)
            {
                score += 5m;
                reasons.Add($"Đánh giá xuất sắc {t.AverageRating:N1}⭐");
            }

            if (parsed?.MaxPrice > 0 && t.HourlyRateMin <= parsed.MaxPrice)
            {
                reasons.Add($"Học phí hợp lý (~{t.HourlyRateMin:N0}₫/buổi)");
            }

            if (parsed?.Keywords != null)
            {
                foreach (var kw in parsed.Keywords)
                {
                    if (!string.IsNullOrEmpty(t.Bio) && t.Bio.Contains(kw, StringComparison.OrdinalIgnoreCase))
                    {
                        score += 3m;
                        reasons.Add($"Phù hợp tiêu chí \"{kw}\"");
                        break;
                    }
                }
            }

            scoredList.Add(new TutorSuggestionItemDto
            {
                TutorId = t.TutorId,
                FullName = t.Tutor.FullName,
                AvatarUrl = t.Tutor.AvatarUrl,
                RankNo = rank++,
                MatchScore = Math.Min(99.0m, score),
                Reason = reasons.Any() ? string.Join(" • ", reasons) : "Đáp ứng đầy đủ tiêu chí tìm kiếm của bạn",
                HourlyRateMin = t.HourlyRateMin ?? 0m,
                HourlyRateMax = t.HourlyRateMax ?? 0m,
                AverageRating = t.AverageRating,
                TotalReviews = t.TotalReviews,
                TeachingMode = t.TeachingMode,
                VerificationStatus = t.VerificationStatus,
                Bio = t.Bio,
                University = t.University,
                SubjectNames = t.TutorSubjects.Select(s => s.Subject.SubjectName).ToList()
            });
        }

        scoredList = scoredList.OrderByDescending(s => s.MatchScore).ToList();
        // Cập nhật lại rank
        for (int i = 0; i < scoredList.Count; i++)
        {
            scoredList[i].RankNo = (byte)(i + 1);
        }

        return new NaturalSearchResultDto
        {
            Prompt = prompt,
            Filter = new NaturalSearchParsedFilterDto
            {
                SubjectName = parsed?.SubjectName,
                GradeLevel = parsed?.GradeLevel,
                Gender = parsed?.Gender,
                TeachingMode = parsed?.TeachingMode,
                PreferredDays = parsed?.PreferredDays ?? new(),
                PreferredTime = parsed?.PreferredTime,
                MinPrice = parsed?.MinPrice,
                MaxPrice = parsed?.MaxPrice,
                Keywords = parsed?.Keywords ?? new(),
                Explanation = parsed?.Explanation ?? "Đã tự động trích xuất các tiêu chí tìm kiếm từ câu hỏi của bạn."
            },
            Tutors = scoredList
        };
    }

    private static GeminiNaturalSearchOutput FallbackParseNaturalSearchQuery(string prompt)
    {
        var lower = prompt.ToLowerInvariant();
        string? subject = null;
        var subjectRules = new (string[] Patterns, string Canonical)[]
        {
            (new[] { "tiếng anh", "anh văn", "english", "ielts", "toeic" }, "Tiếng Anh"),
            (new[] { "vật lý", "môn lý", "dạy lý", "lý 1", "lý 6", "lý 7", "lý 8", "lý 9" }, "Vật Lý"),
            (new[] { "hóa học", "môn hóa", "dạy hóa", "hóa 1", "hóa 8", "hóa 9" }, "Hóa Học"),
            (new[] { "ngữ văn", "môn văn", "dạy văn", "làm văn", "văn 1", "văn 6", "văn 7", "văn 8", "văn 9" }, "Ngữ Văn"),
            (new[] { "sinh học", "môn sinh", "dạy sinh", "sinh 1" }, "Sinh Học"),
            (new[] { "lịch sử", "môn sử", "dạy sử" }, "Lịch Sử"),
            (new[] { "địa lý", "môn địa", "dạy địa" }, "Địa Lý"),
            (new[] { "tin học", "lập trình", "code", "python", "c++", "java" }, "Tin Học"),
            (new[] { "tiếng việt" }, "Tiếng Việt"),
            (new[] { "toán" }, "Toán"),
        };
        foreach (var (patterns, canonical) in subjectRules)
        {
            if (patterns.Any(p => lower.Contains(p)))
            {
                subject = canonical;
                break;
            }
        }

        string? grade = null;
        var gradeMatch = Regex.Match(lower, @"\b(?:lớp|l)\s*(1[0-2]|[1-9])\b|\b(?:toán|lý|hóa|văn|anh|sinh|sử|địa)\s+(1[0-2]|[1-9])\b");
        if (gradeMatch.Success)
        {
            var num = !string.IsNullOrEmpty(gradeMatch.Groups[1].Value)
                ? gradeMatch.Groups[1].Value
                : gradeMatch.Groups[2].Value;
            grade = $"Lớp {num}";
        }
        else if (lower.Contains("tiểu học") || lower.Contains("cấp 1"))
            grade = "Tiểu học";
        else if (lower.Contains("thcs") || lower.Contains("cấp 2"))
            grade = "THCS";
        else if (lower.Contains("thpt") || lower.Contains("cấp 3") || lower.Contains("ôn thi đh") || lower.Contains("đại học") || lower.Contains("khối a") || lower.Contains("khối d"))
            grade = lower.Contains("sinh viên") ? "Đại học" : "THPT";

        string? gender = null;
        if (Regex.IsMatch(lower, @"\b(nữ|cô giáo|chị)\b")) gender = "Female";
        else if (Regex.IsMatch(lower, @"\b(nam|thầy giáo|anh)\b")) gender = "Male";

        string? mode = null;
        if (Regex.IsMatch(lower, @"\b(online|trực tuyến|qua mạng|zoom|meet)\b")) mode = "Online";
        else if (Regex.IsMatch(lower, @"\b(offline|tại nhà|trực tiếp)\b")) mode = "Offline";

        var days = new List<string>();
        foreach (Match m in Regex.Matches(lower, @"\b([2-7])\b"))
        {
            var idx = m.Index;
            var prefix = lower[Math.Max(0, idx - 12)..idx];
            if (prefix.Contains("lớp") || prefix.Contains("từ") || prefix.Contains("giá") || prefix.Contains("khối")) continue;
            if (!days.Contains(m.Groups[1].Value)) days.Add(m.Groups[1].Value);
        }
        if (lower.Contains("chủ nhật") || Regex.IsMatch(lower, @"\bcn\b"))
            days.Add("CN");

        string? time = null;
        if (lower.Contains("tối")) time = "Tối";
        else if (lower.Contains("chiều")) time = "Chiều";
        else if (lower.Contains("sáng")) time = "Sáng";

        decimal? maxPrice = null;
        var priceK = Regex.Match(lower, @"(\d{2,4})\s*k\b");
        if (priceK.Success && decimal.TryParse(priceK.Groups[1].Value, out var kVal))
            maxPrice = kVal * 1000m;
        else
        {
            var priceFull = Regex.Match(lower, @"(\d{2,3})[.,](\d{3})\b");
            if (priceFull.Success && decimal.TryParse(priceFull.Groups[1].Value + priceFull.Groups[2].Value, out var fullVal))
                maxPrice = fullVal;
        }

        var keywords = new List<string>();
        var traitHints = new[] { "kiên nhẫn", "tận tâm", "nhiệt tình", "ôn thi đh", "khối a1", "khối a", "lấy lại gốc", "mất gốc", "ielts", "học lực trung bình" };
        foreach (var kw in traitHints)
        {
            if (lower.Contains(kw)) keywords.Add(kw);
        }

        var parts = new List<string>();
        if (subject != null) parts.Add($"môn {subject}");
        if (grade != null) parts.Add(grade);
        if (gender != null) parts.Add(gender == "Female" ? "gia sư nữ" : "gia sư nam");
        if (mode != null) parts.Add(mode);
        if (maxPrice != null) parts.Add($"tối đa {maxPrice.Value:N0}đ/buổi");
        var summary = parts.Count > 0
            ? $"Đã phân tích nhanh tiêu chí: {string.Join(", ", parts)}."
            : "Đã phân tích câu tìm kiếm và sắp xếp các gia sư phù hợp nhất.";

        return new GeminiNaturalSearchOutput
        {
            SubjectName = subject,
            GradeLevel = grade,
            Gender = gender,
            TeachingMode = mode,
            PreferredDays = days,
            PreferredTime = time,
            MaxPrice = maxPrice,
            Keywords = keywords,
            Explanation = summary
        };
    }

    public async Task<List<TopicItemDto>> GetTopicsAsync(int? subjectId, CancellationToken ct = default)
    {
        var query = _db.KnowledgeTopics.Include(t => t.Subject).Where(t => t.IsActive);
        if (subjectId.HasValue)
        {
            query = query.Where(t => t.SubjectId == subjectId.Value);
        }

        var list = await query.OrderBy(t => t.GradeLevel).ThenBy(t => t.TopicName).ToListAsync(ct);
        return list.Select(t => new TopicItemDto
        {
            TopicId = t.TopicId,
            SubjectId = t.SubjectId,
            SubjectName = t.Subject.SubjectName,
            GradeLevel = t.GradeLevel,
            TopicName = t.TopicName,
            TopicCode = t.TopicCode,
            Description = t.Description
        }).ToList();
    }

    // === PRIVATE HELPERS ===

    private void ValidateImage(IFormFile file, string role)
    {
        if (file.Length > 10 * 1024 * 1024)
            throw new ArgumentException($"Dung lượng ảnh {role} tối đa 10 MB.");

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrEmpty(ext) || !AllowedExtensions.Contains(ext))
            throw new ArgumentException($"Ảnh {role} chỉ chấp nhận định dạng JPG, PNG, WEBP.");
    }

    private async Task<string> SaveDiagnosisImageAsync(
        byte[] bytes,
        IFormFile file,
        int studentId,
        string role,
        CancellationToken ct)
    {
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var safeName = $"diag_{studentId}_{role}_{DateTime.UtcNow.Ticks}{ext}";
        return await _storage.UploadBytesAsync(bytes, safeName, $"diagnoses/{studentId}", ct);
    }

    private static async Task<byte[]> ReadFileBytesAsync(IFormFile file, CancellationToken ct)
    {
        using var ms = new MemoryStream();
        await file.CopyToAsync(ms, ct);
        return ms.ToArray();
    }

    private static string? Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrEmpty(value) || value.Length <= maxLength)
            return value;
        return value[..maxLength];
    }

    private static string GetSafeMime(IFormFile file)
    {
        if (!string.IsNullOrWhiteSpace(file.ContentType) &&
            file.ContentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
        {
            return file.ContentType;
        }

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        return ext switch
        {
            ".png" => "image/png",
            ".webp" => "image/webp",
            _ => "image/jpeg"
        };
    }

    private async Task<List<TutorSuggestionItemDto>> FindTop3MatchingTutorsAsync(
        KnowledgeGapDiagnosis diagnosis,
        int? subjectId,
        GeminiDiagnosisOutput aiOutput,
        CancellationToken ct)
    {
        var candidatesQuery = _db.TutorProfiles
            .Include(t => t.Tutor)
            .Include(t => t.TutorSubjects)
                .ThenInclude(ts => ts.Subject)
            .Where(t => t.IsPublished && t.Tutor.Status == "Active");

        var matchingSubIds = await FindMatchingSubjectIdsAsync(aiOutput?.SubjectName, ct);
        if (subjectId.HasValue && !matchingSubIds.Contains(subjectId.Value))
        {
            matchingSubIds.Add(subjectId.Value);
        }

        if (matchingSubIds.Any())
        {
            candidatesQuery = candidatesQuery.Where(t => t.TutorSubjects.Any(ts => matchingSubIds.Contains(ts.SubjectId)));
        }

        var candidates = await candidatesQuery.ToListAsync(ct);
        if (!candidates.Any())
        {
            // Fallback nếu không có ai dạy đúng subjectId
            candidates = await _db.TutorProfiles
                .Include(t => t.Tutor)
                .Include(t => t.TutorSubjects)
                    .ThenInclude(ts => ts.Subject)
                .Where(t => t.IsPublished && t.Tutor.Status == "Active")
                .Take(5)
                .ToListAsync(ct);
        }

        // Lấy điểm thi test chuyên môn của các gia sư
        var tutorIds = candidates.Select(c => c.TutorId).ToList();
        var testAttempts = await _db.TutorTestAttempts
            .Where(a => tutorIds.Contains(a.TutorId) && a.IsPassed)
            .OrderByDescending(a => a.ScorePercent)
            .ToListAsync(ct);

        var scored = new List<(TutorProfile tutor, decimal score, decimal? testScore, string reason)>();

        foreach (var tutor in candidates)
        {
            var bestAttempt = testAttempts.FirstOrDefault(a =>
                a.TutorId == tutor.TutorId &&
                (!matchingSubIds.Any() || (a.SubjectId.HasValue && matchingSubIds.Contains(a.SubjectId.Value))));
            decimal testScore = bestAttempt?.ScorePercent ?? (tutor.VerificationStatus == "Verified" ? 85m : 75m);
            decimal ratingScore = (tutor.AverageRating > 0 ? tutor.AverageRating : 4.8m) * 20m;
            decimal bonus = 0m;

            var reasons = new List<string>();

            if (bestAttempt != null)
            {
                bonus += 10m;
                reasons.Add($"Đạt {bestAttempt.ScorePercent:N0}% điểm bài test năng lực chuyên môn");
            }
            else
            {
                reasons.Add("Hồ sơ năng lực chuyên môn đã được kiểm duyệt");
            }

            if (tutor.AverageRating >= 4.8m)
            {
                reasons.Add($"Đánh giá xuất sắc {tutor.AverageRating:N1}⭐ ({tutor.TotalReviews} đánh giá)");
            }

            if (!string.IsNullOrEmpty(aiOutput?.TopicName) && !string.IsNullOrEmpty(tutor.Bio) &&
                tutor.Bio.Contains(aiOutput.TopicName, StringComparison.OrdinalIgnoreCase))
            {
                bonus += 10m;
                reasons.Add($"Chuyên gia kèm cặp chuyên đề {aiOutput.TopicName}");
            }
            else
            {
                reasons.Add($"Nhiều năm kinh nghiệm lấy lại gốc môn {aiOutput?.SubjectName ?? "học"}");
            }

            // Công thức: MatchScore = 50% TestScore + 30% RatingScore + 20% Bonus
            decimal totalScore = Math.Min(99.5m, (testScore * 0.50m) + (ratingScore * 0.30m) + (bonus * 0.20m));
            scored.Add((tutor, totalScore, bestAttempt?.ScorePercent, string.Join(" • ", reasons)));
        }

        var top3 = scored
            .OrderByDescending(s => s.score)
            .Take(3)
            .ToList();

        var result = new List<TutorSuggestionItemDto>();
        byte rank = 1;
        foreach (var (t, score, testSc, reason) in top3)
        {
            result.Add(new TutorSuggestionItemDto
            {
                TutorId = t.TutorId,
                FullName = t.Tutor.FullName,
                AvatarUrl = t.Tutor.AvatarUrl,
                RankNo = rank++,
                MatchScore = score,
                Reason = reason,
                TestScore = testSc,
                HourlyRateMin = t.HourlyRateMin ?? 0m,
                HourlyRateMax = t.HourlyRateMax ?? 0m,
                AverageRating = t.AverageRating,
                TotalReviews = t.TotalReviews,
                TeachingMode = t.TeachingMode,
                VerificationStatus = t.VerificationStatus,
                Bio = t.Bio,
                University = t.University,
                SubjectNames = t.TutorSubjects.Select(s => s.Subject.SubjectName).ToList()
            });
        }

        return result;
    }

    private async Task<Subject?> FindMatchingSubjectAsync(string? subjectName, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(subjectName)) return null;

        var clean = subjectName.Trim();
        var folded = VietnameseText.Fold(clean);

        var subjects = await _db.Subjects.ToListAsync(ct);
        return subjects.FirstOrDefault(s =>
            string.Equals(s.SubjectName, clean, StringComparison.OrdinalIgnoreCase) ||
            VietnameseText.Fold(s.SubjectName).Equals(folded, StringComparison.OrdinalIgnoreCase) ||
            s.SubjectName.Contains(clean, StringComparison.OrdinalIgnoreCase));
    }

    private async Task<List<int>> FindMatchingSubjectIdsAsync(string? subjectName, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(subjectName)) return new List<int>();

        var clean = subjectName.Trim();
        var folded = VietnameseText.Fold(clean);

        var subjects = await _db.Subjects.ToListAsync(ct);
        return subjects
            .Where(s =>
                string.Equals(s.SubjectName, clean, StringComparison.OrdinalIgnoreCase) ||
                VietnameseText.Fold(s.SubjectName).Equals(folded, StringComparison.OrdinalIgnoreCase) ||
                s.SubjectName.Contains(clean, StringComparison.OrdinalIgnoreCase) ||
                clean.Contains(s.SubjectName, StringComparison.OrdinalIgnoreCase))
            .Select(s => s.SubjectId)
            .ToList();
    }

    private async Task<KnowledgeTopic?> FindOrCreateTopicAsync(
        int? subjectId,
        string? topicName,
        string? topicCode,
        string? gradeLevel,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(topicName) || !subjectId.HasValue) return null;

        var cleanName = topicName.Trim();
        var existing = await _db.KnowledgeTopics
            .FirstOrDefaultAsync(t => t.SubjectId == subjectId.Value &&
                (t.TopicName == cleanName || (topicCode != null && t.TopicCode == topicCode)), ct);

        if (existing != null) return existing;

        var newTopic = new KnowledgeTopic
        {
            SubjectId = subjectId.Value,
            TopicName = cleanName,
            TopicCode = topicCode ?? $"TOPIC_{DateTime.UtcNow.Ticks % 100000}",
            GradeLevel = gradeLevel,
            Description = $"Chuyên đề kiến thức được AI tự động phân tích: {cleanName}",
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        _db.KnowledgeTopics.Add(newTopic);
        await _db.SaveChangesAsync(ct);
        return newTopic;
    }

    public async Task<TutorCvComparisonResultDto> CompareTutorsCvAsync(
        CompareTutorsRequestDto request,
        CancellationToken ct = default)
    {
        var ids = (request.TutorIds ?? new List<int>())
            .Where(id => id > 0)
            .Distinct()
            .Take(4)
            .ToList();

        if (ids.Count < 2)
            throw new ArgumentException("Vui lòng chọn ít nhất 2 gia sư (tối đa 4) để phân tích và so sánh CV.");

        var tutors = await _db.TutorProfiles
            .AsNoTracking()
            .Include(t => t.Tutor)
            .Include(t => t.TutorSubjects).ThenInclude(ts => ts.Subject)
            .Include(t => t.TutorCertificates)
            .Include(t => t.TutorTestAttempts).ThenInclude(a => a.Subject)
            .Where(t => ids.Contains(t.TutorId))
            .ToListAsync(ct);

        if (tutors.Count < 2)
            throw new ArgumentException("Không tìm thấy đủ hồ sơ gia sư hợp lệ để so sánh.");

        var completedCounts = await _db.Bookings
            .AsNoTracking()
            .Where(b => ids.Contains(b.TutorId) && b.Status == "Completed")
            .GroupBy(b => b.TutorId)
            .Select(g => new { TutorId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.TutorId, x => x.Count, ct);

        var orderedTutors = ids
            .Select(id => tutors.FirstOrDefault(t => t.TutorId == id))
            .Where(t => t != null)
            .Cast<TutorProfile>()
            .ToList();

        var maxPriceInGroup = orderedTutors
            .Select(t => t.HourlyRateMin ?? t.HourlyRateMax ?? 0m)
            .DefaultIfEmpty(0m)
            .Max();

        var items = orderedTutors.Select(t =>
        {
            var rate = t.HourlyRateMin ?? t.HourlyRateMax ?? 0m;
            var exp = t.YearsOfExperience ?? 0;
            var completed = completedCounts.TryGetValue(t.TutorId, out var cCount) ? cCount : 0;
            var certs = t.TutorCertificates
                .Select(c => string.IsNullOrWhiteSpace(c.IssuedBy)
                    ? c.CertificateName
                    : $"{c.CertificateName} ({c.IssuedBy})")
                .ToList();
            var passedTests = t.TutorTestAttempts
                .Where(a => a.IsPassed)
                .Select(a =>
                {
                    var label = a.Subject?.SubjectName ?? (a.TestType == "Pedagogical" ? "Kỹ năng sư phạm" : a.TestType);
                    return $"{label}: {a.CorrectCount}/{a.TotalQuestions} ({a.ScorePercent:0}%)";
                })
                .Distinct()
                .ToList();
            var subjects = t.TutorSubjects
                .Where(ts => ts.Subject != null)
                .Select(ts => ts.Subject.SubjectName)
                .Distinct()
                .ToList();

            var eduScore = (!string.IsNullOrWhiteSpace(t.University) ? 72 : 55) + (!string.IsNullOrWhiteSpace(t.Major) ? 18 : 0);
            var expScore = Math.Min(98, 55 + exp * 8 + Math.Min(20, completed * 2));
            var certTestScore = Math.Min(98, 52 + certs.Count * 12 + passedTests.Count * 10);
            var ratingScore = t.TotalReviews > 0
                ? (int)Math.Min(100, Math.Round(t.AverageRating * 18m + Math.Min(10m, t.TotalReviews)))
                : 65;
            var priceScore = rate <= 0 || maxPriceInGroup <= 0
                ? 75
                : (int)Math.Clamp(Math.Round(100m - (rate / maxPriceInGroup) * 30m), 55, 95);

            var overall = (int)Math.Round(
                eduScore * 0.22 +
                expScore * 0.23 +
                certTestScore * 0.22 +
                ratingScore * 0.20 +
                priceScore * 0.13);

            var strengths = new List<string>();
            if (!string.IsNullOrWhiteSpace(t.University))
                strengths.Add($"Nền tảng {t.University}{(!string.IsNullOrWhiteSpace(t.Major) ? $" · {t.Major}" : "")}");
            if (exp > 0 || completed > 0)
                strengths.Add($"{exp} năm kinh nghiệm, đã hoàn thành {completed} buổi dạy");
            if (certs.Count > 0 || passedTests.Count > 0)
                strengths.Add($"{certs.Count} chứng chỉ, vượt qua {passedTests.Count} bài kiểm tra năng lực");
            if (t.AverageRating >= 4.5m && t.TotalReviews > 0)
                strengths.Add($"Đánh giá cao {t.AverageRating:0.0}★ ({t.TotalReviews} lượt)");
            if (strengths.Count == 0)
                strengths.Add("Hồ sơ đã xác thực thông tin cơ bản");

            var weaknesses = new List<string>();
            if (certs.Count == 0) weaknesses.Add("Chưa bổ sung chứng chỉ học thuật đính kèm");
            if (t.TotalReviews == 0) weaknesses.Add("Chưa có nhiều đánh giá từ học viên trước");
            if (exp == 0) weaknesses.Add("Số năm kinh nghiệm còn mới");
            if (weaknesses.Count == 0) weaknesses.Add("Nên trao đổi thêm về lộ trình cụ thể trước khi đăng ký gói tháng");

            return new TutorCvComparisonItemDto
            {
                TutorId = t.TutorId,
                FullName = t.Tutor?.FullName ?? $"Gia sư #{t.TutorId}",
                AvatarUrl = t.Tutor?.AvatarUrl,
                Gender = t.Tutor?.Gender,
                University = t.University,
                Major = t.Major,
                YearsOfExperience = exp,
                HourlyRate = rate,
                AverageRating = t.AverageRating,
                TotalReviews = t.TotalReviews,
                CompletedLessons = completed,
                CertificatesCount = certs.Count,
                Certificates = certs,
                PassedTests = passedTests,
                Subjects = subjects,
                City = t.Tutor?.City,
                District = t.Tutor?.District,
                TeachingMode = t.TeachingMode,
                OverallScore = overall,
                CriteriaScores = new TutorCvCriteriaScoresDto
                {
                    EducationScore = Math.Clamp(eduScore, 0, 100),
                    ExperienceScore = Math.Clamp(expScore, 0, 100),
                    CertificateAndTestScore = Math.Clamp(certTestScore, 0, 100),
                    RatingAndTrackRecordScore = Math.Clamp(ratingScore, 0, 100),
                    PriceValueScore = Math.Clamp(priceScore, 0, 100)
                },
                Strengths = strengths,
                Weaknesses = weaknesses,
                BestFor = rate > 0 && rate == orderedTutors.Min(x => x.HourlyRateMin ?? x.HourlyRateMax ?? decimal.MaxValue)
                    ? "Phù hợp học viên tối ưu ngân sách theo tháng"
                    : "Phù hợp học viên ưu tiên nền tảng chuyên môn và chứng chỉ",
                AiSummary = !string.IsNullOrWhiteSpace(t.Bio)
                    ? t.Bio.Length > 180 ? t.Bio[..180] + "..." : t.Bio
                    : $"{t.Tutor?.FullName} dạy {string.Join(", ", subjects.Take(3))}."
            };
        }).ToList();

        var bestFallback = items.OrderByDescending(i => i.OverallScore).First();
        var usedAi = false;
        int? recommendedId = bestFallback.TutorId;
        var verdict = $"{bestFallback.FullName} đạt điểm tổng hợp cao nhất ({bestFallback.OverallScore}/100) dựa trên học vấn, kinh nghiệm, chứng chỉ và đánh giá thực tế.";
        var highlights = new List<string>
        {
            $"Học vấn & Chuyên môn: {items.OrderByDescending(x => x.CriteriaScores.EducationScore).First().FullName} nổi bật nhất.",
            $"Kinh nghiệm & Thực chiến: {items.OrderByDescending(x => x.CriteriaScores.ExperienceScore).First().FullName} có bề dày dạy học tốt nhất.",
            $"Chi phí / Giá trị: {items.OrderBy(x => x.HourlyRate > 0 ? x.HourlyRate : decimal.MaxValue).First().FullName} có mức học phí cạnh tranh nhất."
        };

        try
        {
            var aiResult = await _gemini.CompareTutorsCvAsync(items, request.StudentGoal, ct);
            if (aiResult?.Tutors is { Count: > 0 })
            {
                usedAi = true;
                if (aiResult.RecommendedTutorId.HasValue && items.Any(x => x.TutorId == aiResult.RecommendedTutorId.Value))
                    recommendedId = aiResult.RecommendedTutorId;
                if (!string.IsNullOrWhiteSpace(aiResult.OverallVerdict))
                    verdict = aiResult.OverallVerdict.Trim();
                if (aiResult.ComparisonHighlights is { Count: > 0 })
                    highlights = aiResult.ComparisonHighlights.Where(s => !string.IsNullOrWhiteSpace(s)).ToList();

                foreach (var aiItem in aiResult.Tutors)
                {
                    var target = items.FirstOrDefault(x => x.TutorId == aiItem.TutorId);
                    if (target == null) continue;
                    if (aiItem.OverallScore > 0) target.OverallScore = Math.Clamp(aiItem.OverallScore, 1, 100);
                    if (aiItem.EducationScore > 0) target.CriteriaScores.EducationScore = Math.Clamp(aiItem.EducationScore, 1, 100);
                    if (aiItem.ExperienceScore > 0) target.CriteriaScores.ExperienceScore = Math.Clamp(aiItem.ExperienceScore, 1, 100);
                    if (aiItem.CertificateAndTestScore > 0) target.CriteriaScores.CertificateAndTestScore = Math.Clamp(aiItem.CertificateAndTestScore, 1, 100);
                    if (aiItem.RatingAndTrackRecordScore > 0) target.CriteriaScores.RatingAndTrackRecordScore = Math.Clamp(aiItem.RatingAndTrackRecordScore, 1, 100);
                    if (aiItem.PriceValueScore > 0) target.CriteriaScores.PriceValueScore = Math.Clamp(aiItem.PriceValueScore, 1, 100);
                    if (aiItem.Strengths is { Count: > 0 }) target.Strengths = aiItem.Strengths;
                    if (aiItem.Weaknesses is { Count: > 0 }) target.Weaknesses = aiItem.Weaknesses;
                    if (!string.IsNullOrWhiteSpace(aiItem.BestFor)) target.BestFor = aiItem.BestFor.Trim();
                    if (!string.IsNullOrWhiteSpace(aiItem.AiSummary)) target.AiSummary = aiItem.AiSummary.Trim();
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Gemini CV comparison unavailable, using deterministic scoring fallback.");
        }

        return new TutorCvComparisonResultDto
        {
            StudentGoal = request.StudentGoal?.Trim(),
            UsedAi = usedAi,
            RecommendedTutorId = recommendedId,
            OverallVerdict = verdict,
            ComparisonHighlights = highlights,
            Tutors = items.OrderByDescending(i => i.OverallScore).ToList()
        };
    }

    private static DiagnosisResultDto MapDiagnosisDto(KnowledgeGapDiagnosis d)
    {
        GeminiDiagnosisOutput? rawParsed = null;
        if (!string.IsNullOrEmpty(d.RawAiJson))
        {
            try
            {
                rawParsed = JsonSerializer.Deserialize<GeminiDiagnosisOutput>(
                    d.RawAiJson,
                    new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            }
            catch
            {
                rawParsed = null;
            }
        }

        return new DiagnosisResultDto
        {
            DiagnosisId = d.DiagnosisId,
            ImageUrl = d.ImageUrl,
            SubjectName = d.Subject?.SubjectName ?? rawParsed?.SubjectName,
            GradeLevel = d.GradeLevel ?? rawParsed?.GradeLevel,
            TopicName = d.Topic?.TopicName ?? rawParsed?.TopicName,
            TopicCode = d.Topic?.TopicCode ?? rawParsed?.TopicCode,
            Severity = rawParsed?.Severity ?? "Moderate",
            OcrText = d.OcrText,
            ProblemText = rawParsed?.ProblemText,
            StudentSolutionText = rawParsed?.StudentSolutionText,
            CorrectSteps = rawParsed?.CorrectSteps,
            IncorrectOrIncompleteSteps = rawParsed?.IncorrectOrIncompleteSteps,
            ErrorCause = rawParsed?.ErrorCause,
            AiSummary = d.AiSummary,
            GapDetail = d.GapDetail,
            StudentMistake = rawParsed?.StudentMistake,
            StudyPlan = rawParsed?.StudyPlan,
            Status = d.Status,
            CreatedAt = d.CreatedAt,
            SuggestedTutors = d.TutorMatchSuggestions
                .OrderBy(s => s.RankNo)
                .Select(s => new TutorSuggestionItemDto
                {
                    TutorId = s.TutorId,
                    FullName = s.Tutor?.Tutor?.FullName ?? "Gia sư",
                    AvatarUrl = s.Tutor?.Tutor?.AvatarUrl,
                    RankNo = s.RankNo,
                    MatchScore = s.MatchScore,
                    Reason = s.Reason,
                    HourlyRateMin = s.Tutor?.HourlyRateMin ?? 0m,
                    HourlyRateMax = s.Tutor?.HourlyRateMax ?? 0m,
                    AverageRating = s.Tutor?.AverageRating ?? 0m,
                    TotalReviews = s.Tutor?.TotalReviews ?? 0,
                    TeachingMode = s.Tutor?.TeachingMode ?? "Both",
                    VerificationStatus = s.Tutor?.VerificationStatus ?? "Verified",
                    Bio = s.Tutor?.Bio,
                    University = s.Tutor?.University,
                    SubjectNames = s.Tutor?.TutorSubjects
                        .Where(ts => ts.Subject != null)
                        .Select(ts => ts.Subject.SubjectName)
                        .ToList() ?? new List<string>()
                }).ToList()
        };
    }
}
