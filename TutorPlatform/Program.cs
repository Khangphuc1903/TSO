using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Npgsql;
using System.Security.Claims;
using System.Text;
using TutorPlatform.API.Services;
using TutorPlatform.Datas;
using TutorPlatform.Helpers;
using TutorPlatform.Hubs;
using TutorPlatform.Services;

AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);

var builder = WebApplication.CreateBuilder(args);
if (builder.Environment.IsDevelopment())
{
    builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true);
}
builder.Configuration.AddEnvironmentVariables();
builder.Configuration.AddCommandLine(args);

static bool IsPostgresConnection(string? connStr)
{
    if (string.IsNullOrWhiteSpace(connStr)) return false;
    var trimmed = connStr.Trim();
    return trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
        || trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)
        || trimmed.Contains("Host=", StringComparison.OrdinalIgnoreCase);
}

static string NormalizePostgresConnectionString(string connStr)
{
    var trimmed = connStr.Trim();
    if (trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
        trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
    {
        var uri = new Uri(trimmed);
        var userInfo = uri.UserInfo.Split(':', 2);
        var npgBuilder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.Port > 0 ? uri.Port : 5432,
            Database = uri.AbsolutePath.TrimStart('/'),
            Username = userInfo.Length > 0 ? Uri.UnescapeDataString(userInfo[0]) : "",
            Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : "",
            SslMode = SslMode.Require,
            Pooling = true,
        };
        return npgBuilder.ConnectionString;
    }
    return trimmed;
}

var defaultConnection = builder.Configuration.GetConnectionString("DefaultConnection");
builder.Services.AddDbContext<TutorPlatformDbContext>(options =>
{
    if (IsPostgresConnection(defaultConnection))
        options.UseNpgsql(NormalizePostgresConnectionString(defaultConnection!));
    else
        options.UseSqlServer(defaultConnection);
});

var allowedOrigins = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
{
    "https://tso-sand.vercel.app"
};
foreach (var item in builder.Configuration.GetSection("Cors:AllowedOrigins").GetChildren())
{
    if (!string.IsNullOrWhiteSpace(item.Value))
        allowedOrigins.Add(item.Value.Trim().TrimEnd('/'));
}
var rawCorsOrigins = builder.Configuration["Cors:AllowedOrigins"];
if (!string.IsNullOrWhiteSpace(rawCorsOrigins))
{
    foreach (var item in rawCorsOrigins.Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
    {
        allowedOrigins.Add(item.TrimEnd('/'));
    }
}

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowReactApp", policy =>
    {
        policy.SetIsOriginAllowed(origin =>
        {
            if (string.IsNullOrWhiteSpace(origin) || !Uri.TryCreate(origin, UriKind.Absolute, out var uri))
                return false;

            if (uri.Host is "localhost" or "127.0.0.1")
                return true;

            var normalized = $"{uri.Scheme}://{uri.Authority}";
            if (allowedOrigins.Contains(normalized))
                return true;

            // Allow preview deployments scoped to the TutorPlatform Vercel team.
            return uri.Scheme == Uri.UriSchemeHttps
                && uri.Host.EndsWith("-tutor-platform5.vercel.app", StringComparison.OrdinalIgnoreCase);
        })
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
        // SignalR cần credentials; origin React phải khớp chính xác.
    });
});

// Máy dev không cần nhập khóa: tự sinh một khóa riêng cho máy, nằm ngoài thư mục git.
// Môi trường khác bắt buộc phải có Jwt__Key.
if (builder.Environment.IsDevelopment() && string.IsNullOrWhiteSpace(builder.Configuration["Jwt:Key"]))
{
    builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Jwt:Key"] = DevJwtKey.GetOrCreate()
    });
}

var jwtKey = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || Encoding.UTF8.GetByteCount(jwtKey) < 32)
{
    throw new InvalidOperationException(
        "Thiếu cấu hình Jwt:Key (tối thiểu 32 ký tự). " +
        "Khi deploy: đặt biến môi trường Jwt__Key.");
}
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = true;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            RoleClaimType = ClaimTypes.Role,
            NameClaimType = ClaimTypes.NameIdentifier
        };
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
                    context.Token = accessToken;
                return Task.CompletedTask;
            },
            OnAuthenticationFailed = context =>
            {
                var p = context.Request.Path.Value ?? "";
                if (p.StartsWith("/api/Auth", StringComparison.OrdinalIgnoreCase) &&
                    !p.Contains("/me", StringComparison.OrdinalIgnoreCase) &&
                    !p.Contains("/profile", StringComparison.OrdinalIgnoreCase) &&
                    !p.Contains("change-password", StringComparison.OrdinalIgnoreCase))
                    context.NoResult();
                return Task.CompletedTask;
            }
        };
    });
builder.Services.AddSingleton<IUserIdProvider, NameUserIdProvider>();
// Nét vẽ bảng trắng SOS có thể vượt giới hạn mặc định 32 KB và làm rớt kết nối.
builder.Services.AddSignalR(options => options.MaximumReceiveMessageSize = 128 * 1024);
builder.Services.AddHttpClient();
builder.Services.AddSingleton<CloudinaryStorageService>();
builder.Services.AddScoped<EmailService>();
builder.Services.AddScoped<JwtHelper>();
builder.Services.AddScoped<TutorSearchService>();
builder.Services.AddScoped<SubjectSearchService>();
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<ReviewService>();
builder.Services.AddScoped<NotificationService>();
builder.Services.AddScoped<BookingService>();
builder.Services.AddScoped<ChatService>();
builder.Services.AddScoped<StudyGroupService>();
builder.Services.AddScoped<GroupFeedService>();
builder.Services.AddScoped<GroupChatService>();
builder.Services.AddScoped<TutorWorkspaceService>();
builder.Services.AddScoped<TutorTestService>();
builder.Services.AddScoped<PaymentService>();
builder.Services.AddScoped<SosService>();
builder.Services.AddScoped<AiGeminiService>();
builder.Services.AddScoped<IdentityVerificationService>();
builder.Services.AddHostedService<IdentityImagePurgeService>();
builder.Services.AddScoped<AiMatchmakerService>();
builder.Services.AddScoped<GoogleCalendarMeetService>();
builder.Services.AddScoped<WalletService>();

var payOsSection = builder.Configuration.GetSection("PayOS");
builder.Services.AddSingleton(new PayOS.PayOSClient(
    payOsSection["ClientId"] ?? "",
    payOsSection["ApiKey"] ?? "",
    payOsSection["ChecksumKey"] ?? ""
));

builder.Services.AddHostedService<LessonReminderService>();
builder.Services.AddHostedService<BookingPaymentExpiryService>();
builder.Services.AddHostedService<SosSessionExpiryService>();
builder.Services.AddHostedService<TutorTestRunExpiryService>();
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = 10_000_000;
});
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.CustomSchemaIds(type => (type.FullName ?? type.Name).Replace("+", "."));
    options.MapType<IFormFile>(() => new Microsoft.OpenApi.Models.OpenApiSchema
    {
        Type = "string",
        Format = "binary"
    });
});

var app = builder.Build();



if (args.Contains("--seed-demo"))
{
    await DemoTutorSeeder.SeedAsync(app.Services);
    return;
}

try
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<TutorPlatformDbContext>();
    await KnowledgeTopicSeeder.SeedTopicsAsync(db);
    if (db.Database.IsSqlServer())
    {
        await db.Database.ExecuteSqlRawAsync(@"
        IF OBJECT_ID(N'dbo.Payments', N'U') IS NOT NULL AND COL_LENGTH('dbo.Payments', 'PayoutProofUrl') IS NULL
            ALTER TABLE dbo.Payments ADD PayoutProofUrl NVARCHAR(500) NULL;
        IF OBJECT_ID(N'dbo.Refunds', N'U') IS NOT NULL AND COL_LENGTH('dbo.Refunds', 'RefundProofUrl') IS NULL
            ALTER TABLE dbo.Refunds ADD RefundProofUrl NVARCHAR(500) NULL;
        IF OBJECT_ID(N'dbo.Refunds', N'U') IS NOT NULL AND COL_LENGTH('dbo.Refunds', 'AdminConfirmedAt') IS NULL
            ALTER TABLE dbo.Refunds ADD AdminConfirmedAt DATETIME2 NULL;
        IF OBJECT_ID(N'dbo.SosRequests', N'U') IS NOT NULL AND COL_LENGTH('dbo.SosRequests', 'RefundProofUrl') IS NULL
            ALTER TABLE dbo.SosRequests ADD RefundProofUrl NVARCHAR(500) NULL;
        IF OBJECT_ID(N'dbo.SosRequests', N'U') IS NOT NULL AND COL_LENGTH('dbo.SosRequests', 'RefundConfirmedAt') IS NULL
            ALTER TABLE dbo.SosRequests ADD RefundConfirmedAt DATETIME2 NULL;
        IF OBJECT_ID(N'dbo.SosSessions', N'U') IS NOT NULL AND COL_LENGTH('dbo.SosSessions', 'TutorPaidAt') IS NULL
            ALTER TABLE dbo.SosSessions ADD TutorPaidAt DATETIME2 NULL;
        IF OBJECT_ID(N'dbo.SosSessions', N'U') IS NOT NULL AND COL_LENGTH('dbo.SosSessions', 'PayoutProofUrl') IS NULL
            ALTER TABLE dbo.SosSessions ADD PayoutProofUrl NVARCHAR(500) NULL;
        IF OBJECT_ID(N'dbo.Bookings', N'U') IS NOT NULL AND COL_LENGTH('dbo.Bookings', 'PaymentDeadlineAt') IS NULL
            ALTER TABLE dbo.Bookings ADD PaymentDeadlineAt DATETIME2 NULL;
        IF OBJECT_ID(N'dbo.Bookings', N'U') IS NOT NULL AND COL_LENGTH('dbo.Bookings', 'MeetingUrl') IS NULL
            ALTER TABLE dbo.Bookings ADD MeetingUrl NVARCHAR(500) NULL;
        IF OBJECT_ID(N'dbo.Bookings', N'U') IS NOT NULL AND COL_LENGTH('dbo.Bookings', 'GoogleEventId') IS NULL
            ALTER TABLE dbo.Bookings ADD GoogleEventId NVARCHAR(200) NULL;
        IF OBJECT_ID(N'dbo.StudyGroups', N'U') IS NOT NULL AND COL_LENGTH('dbo.StudyGroups', 'TargetAudience') IS NULL
            ALTER TABLE dbo.StudyGroups ADD TargetAudience NVARCHAR(300) NULL;
        IF OBJECT_ID(N'dbo.StudyGroups', N'U') IS NOT NULL AND COL_LENGTH('dbo.StudyGroups', 'Slogan') IS NULL
            ALTER TABLE dbo.StudyGroups ADD Slogan NVARCHAR(300) NULL;
        IF OBJECT_ID(N'dbo.LessonReports', N'U') IS NOT NULL AND COL_LENGTH('dbo.LessonReports', 'AttendanceStatus') IS NULL
            ALTER TABLE dbo.LessonReports ADD AttendanceStatus NVARCHAR(30) NOT NULL CONSTRAINT DF_LessonReports_AttendanceStatus DEFAULT N'Present';
        IF OBJECT_ID(N'dbo.LessonReports', N'U') IS NOT NULL AND COL_LENGTH('dbo.LessonReports', 'PerformanceLevel') IS NULL
            ALTER TABLE dbo.LessonReports ADD PerformanceLevel NVARCHAR(30) NOT NULL CONSTRAINT DF_LessonReports_PerformanceLevel DEFAULT N'Good';
        IF OBJECT_ID(N'dbo.Users', N'U') IS NOT NULL AND COL_LENGTH('dbo.Users', 'WarningCount') IS NULL
            ALTER TABLE dbo.Users ADD WarningCount INT NOT NULL CONSTRAINT DF_Users_WarningCount DEFAULT 0;
        IF OBJECT_ID(N'dbo.StudyGroups', N'U') IS NOT NULL AND EXISTS (
            SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_NAME = 'StudyGroups' AND COLUMN_NAME = 'StudyGoal' AND CHARACTER_MAXIMUM_LENGTH < 500
        )
            ALTER TABLE dbo.StudyGroups ALTER COLUMN StudyGoal NVARCHAR(500) NOT NULL;
        IF OBJECT_ID(N'dbo.BookingReschedules', N'U') IS NOT NULL AND EXISTS (
            SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_NAME = 'BookingReschedules' AND COLUMN_NAME = 'Reason' AND CHARACTER_MAXIMUM_LENGTH <> -1
        )
            ALTER TABLE dbo.BookingReschedules ALTER COLUMN Reason NVARCHAR(MAX) NULL;
        IF OBJECT_ID(N'dbo.TutorWithdrawalRequests', N'U') IS NULL AND OBJECT_ID(N'dbo.Users', N'U') IS NOT NULL
        BEGIN
            CREATE TABLE dbo.TutorWithdrawalRequests (
                WithdrawalId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                TutorId INT NOT NULL,
                Amount DECIMAL(12, 0) NOT NULL,
                BankCode NVARCHAR(30) NOT NULL,
                BankName NVARCHAR(150) NOT NULL,
                AccountNumber NVARCHAR(50) NOT NULL,
                AccountHolderName NVARCHAR(150) NOT NULL,
                QrCodeUrl NVARCHAR(500) NULL,
                Status NVARCHAR(20) NOT NULL CONSTRAINT DF_TWR_Status DEFAULT N'Pending',
                Note NVARCHAR(500) NULL,
                ProofUrl NVARCHAR(500) NULL,
                ProcessedByAdminId INT NULL,
                ProcessedAt DATETIME2 NULL,
                CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_TWR_CreatedAt DEFAULT (GETUTCDATE()),
                CONSTRAINT FK_TWR_Tutor FOREIGN KEY (TutorId) REFERENCES dbo.Users(UserId)
            );
            CREATE INDEX IX_TWR_Tutor_Created ON dbo.TutorWithdrawalRequests(TutorId, CreatedAt DESC);
        END
    ");
    }
}
catch (Exception ex)
{
    app.Logger.LogWarning(ex, "Không thể tự động nạp chuyên đề kiến thức lúc khởi động.");
}

try
{
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<TutorPlatformDbContext>().EnsureSosChatSchemaAsync();
}
catch (Exception ex)
{
    app.Logger.LogError(ex, "Không tạo được bảng SosSessionMessages. Chat trong phòng SOS sẽ không hoạt động.");
}

app.UseSwagger();
app.UseSwaggerUI();

app.UseCors("AllowReactApp");
if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHub<AppHub>("/hubs/app");
var indexPath = Path.Combine(app.Environment.WebRootPath ?? "", "index.html");
if (File.Exists(indexPath))
{
    app.MapFallback(async context =>
    {
        var path = context.Request.Path.Value ?? "";
        if (path.StartsWith("/api", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/swagger", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/hubs", StringComparison.OrdinalIgnoreCase))
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }
        context.Response.ContentType = "text/html; charset=utf-8";
        await context.Response.SendFileAsync(indexPath);
    });
}
app.Run();