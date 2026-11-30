using CloudinaryDotNet;
using CloudinaryDotNet.Actions;

namespace TutorPlatform.Services;

/// <summary>
/// Uploads media and attachments to Cloudinary when configured, falling back to local wwwroot/uploads otherwise.
/// </summary>
public class CloudinaryStorageService
{
    private static readonly HashSet<string> ImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"
    };

    private static readonly HashSet<string> VideoExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp4", ".mov"
    };

    private readonly Cloudinary? _cloudinary;
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<CloudinaryStorageService> _logger;

    public bool IsConfigured => _cloudinary != null;

    public CloudinaryStorageService(
        IConfiguration config,
        IWebHostEnvironment env,
        ILogger<CloudinaryStorageService> logger)
    {
        _env = env;
        _logger = logger;

        var cloudName = config["Cloudinary:CloudName"]?.Trim();
        var apiKey = config["Cloudinary:ApiKey"]?.Trim();
        var apiSecret = config["Cloudinary:ApiSecret"]?.Trim();

        if (!string.IsNullOrEmpty(cloudName) && !string.IsNullOrEmpty(apiKey) && !string.IsNullOrEmpty(apiSecret))
        {
            _cloudinary = new Cloudinary(new Account(cloudName, apiKey, apiSecret))
            {
                Api = { Secure = true }
            };
        }
        else
        {
            var cloudinaryUrl = config["CLOUDINARY_URL"]?.Trim();
            if (!string.IsNullOrEmpty(cloudinaryUrl))
            {
                _cloudinary = new Cloudinary(cloudinaryUrl)
                {
                    Api = { Secure = true }
                };
            }
        }
    }

    public async Task<string> UploadFormFileAsync(
        IFormFile file,
        string folder,
        string? fileName = null,
        CancellationToken ct = default)
    {
        var ext = Path.GetExtension(file.FileName);
        var effectiveName = string.IsNullOrWhiteSpace(fileName)
            ? $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}"
            : fileName;

        if (_cloudinary == null)
            return await SaveLocalAsync(file.OpenReadStream(), folder, effectiveName, ct);

        await using var stream = file.OpenReadStream();
        return await UploadStreamAsync(stream, effectiveName, folder, ct);
    }

    public async Task<string> UploadBytesAsync(
        byte[] bytes,
        string fileName,
        string folder,
        CancellationToken ct = default)
    {
        await using var stream = new MemoryStream(bytes);
        if (_cloudinary == null)
            return await SaveLocalAsync(stream, folder, fileName, ct);

        return await UploadStreamAsync(stream, fileName, folder, ct);
    }

    public void TryDeleteLocalIfRelative(string? url)
    {
        if (string.IsNullOrWhiteSpace(url) || !url.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
            return;

        try
        {
            var webRoot = _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot");
            var fullPath = Path.Combine(webRoot, url.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
            if (File.Exists(fullPath))
                File.Delete(fullPath);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not delete local upload {Url}", url);
        }
    }

    private async Task<string> UploadStreamAsync(Stream stream, string fileName, string folder, CancellationToken ct)
    {
        var ext = Path.GetExtension(fileName);
        var cleanFolder = folder.Trim('/').Replace('\\', '/');
        var targetFolder = $"tutorplatform/{cleanFolder}";
        var fileDesc = new FileDescription(fileName, stream);

        UploadResult result;
        if (ImageExtensions.Contains(ext))
        {
            result = await _cloudinary!.UploadAsync(new ImageUploadParams
            {
                File = fileDesc,
                Folder = targetFolder,
                UseFilename = false,
                UniqueFilename = true
            }, ct);
        }
        else if (VideoExtensions.Contains(ext))
        {
            result = await _cloudinary!.UploadAsync(new VideoUploadParams
            {
                File = fileDesc,
                Folder = targetFolder,
                UseFilename = false,
                UniqueFilename = true
            }, ct);
        }
        else
        {
            result = await _cloudinary!.UploadAsync(new RawUploadParams
            {
                File = fileDesc,
                Folder = targetFolder,
                UseFilename = false,
                UniqueFilename = true
            }, "raw", ct);
        }

        if (result.Error != null)
            throw new InvalidOperationException($"Cloudinary upload failed: {result.Error.Message}");

        return result.SecureUrl?.ToString()
            ?? result.Url?.ToString()
            ?? throw new InvalidOperationException("Cloudinary did not return a file URL.");
    }

    private async Task<string> SaveLocalAsync(Stream source, string folder, string fileName, CancellationToken ct)
    {
        var webRoot = _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot");
        var segments = folder.Trim('/').Split(new[] { '/', '\\' }, StringSplitOptions.RemoveEmptyEntries);
        var dir = Path.Combine(new[] { webRoot, "uploads" }.Concat(segments).ToArray());
        Directory.CreateDirectory(dir);

        var fullPath = Path.Combine(dir, fileName);
        await using var target = File.Create(fullPath);
        await source.CopyToAsync(target, ct);

        var relativeFolder = string.Join("/", segments);
        return $"/uploads/{relativeFolder}/{fileName}";
    }
}
