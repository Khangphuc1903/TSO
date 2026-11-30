using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;

namespace TutorPlatform.Controllers;

[ApiController]
[Route("api/public")]
public class PublicController : ControllerBase
{
    private readonly TutorPlatformDbContext _db;

    public PublicController(TutorPlatformDbContext db)
    {
        _db = db;
    }

    [HttpGet("home")]
    public async Task<IActionResult> GetHomeData(CancellationToken cancellationToken)
    {
        var tutorCount = await _db.TutorProfiles.CountAsync(t => t.IsPublished, cancellationToken);
        var studentCount = await _db.Users.CountAsync(
            u => u.Role.RoleName == "Student" || u.Role.RoleName == "Parent",
            cancellationToken);
        var reviewSummary = await _db.Reviews
            .Where(r => !r.IsHidden)
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Count = g.Count(),
                Average = g.Average(r => (double)r.Rating)
            })
            .FirstOrDefaultAsync(cancellationToken);
        var reviewCount = reviewSummary?.Count ?? 0;
        var averageRating = reviewSummary != null ? Math.Round(reviewSummary.Average, 2) : 0;

        var testimonials = await _db.Reviews
            .AsNoTracking()
            .Where(r => !r.IsHidden && r.Rating >= 4 && !string.IsNullOrWhiteSpace(r.Comment))
            .OrderByDescending(r => r.CreatedAt)
            .Take(3)
            .Select(r => new
            {
                rating = r.Rating,
                comment = r.Comment,
                studentName = r.Student.FullName,
                tutorName = r.Tutor.Tutor.FullName
            })
            .ToListAsync(cancellationToken);

        var totalSubjects = await _db.Subjects.CountAsync(s => s.IsActive, cancellationToken);
        var topSubjects = await _db.Subjects
            .Where(s => s.IsActive)
            .OrderBy(s => s.SubjectName)
            .Take(8)
            .Select(s => new { s.SubjectId, s.SubjectName, s.EducationLevel })
            .ToListAsync(cancellationToken);

        return Ok(new
        {
            tutorCount,
            studentCount,
            averageRating,
            reviewCount,
            testimonials,
            stats = new
            {
                totalTutors = tutorCount,
                totalSubjects
            },
            subjects = topSubjects
        });
    }

    [HttpPost("contact")]
    public IActionResult SendContact([FromBody] ContactMessageRequest dto)
    {
        return Ok(new { message = "Cảm ơn bạn đã liên hệ. Chúng tôi sẽ phản hồi sớm nhất có thể." });
    }
}

public class ContactMessageRequest
{
    public string? Name { get; set; }
    public string? Email { get; set; }
    public string? Subject { get; set; }
    public string? Message { get; set; }
}
