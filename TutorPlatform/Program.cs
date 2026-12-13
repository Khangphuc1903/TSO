using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Text;
using TutorPlatform.API.Services;
using TutorPlatform.Datas;
using TutorPlatform.Helpers;
using TutorPlatform.Hubs;
using TutorPlatform.Services;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true);

builder.Services.AddDbContext<TutorPlatformDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection")));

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

var jwtKey = builder.Configuration["Jwt:Key"]!;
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
builder.Services.AddSignalR();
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
    ");
}
catch (Exception ex)
{
    app.Logger.LogWarning(ex, "Không thể tự động nạp chuyên đề kiến thức lúc khởi động.");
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