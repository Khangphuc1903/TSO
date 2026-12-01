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
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<CloudinaryStorageService> _logger;

    public bool IsConfigured => _cloudinary != null;

    public CloudinaryStorageService(
        IConfiguration config,
        IWebHostEnvironment env,
        IHttpClientFactory httpClientFactory,
        ILogger<CloudinaryStorageService> logger)
    {
        _env = env;
        _httpClientFactory = httpClientFactory;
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

    public async Task<string> UploadPrivateImageBytesAsync(
        byte[] bytes,
        int documentId,
        string stem,
        string mime,
        CancellationToken ct = default)
    {
        if (_cloudinary == null)
            throw new InvalidOperationException("Cloudinary is not configured.");

        var ext = mime switch
        {
            "image/png" => ".png",
            "image/webp" => ".webp",
            _ => ".jpg"
        };
        var publicId = $"tutorplatform/identity-hold/{documentId}/{stem}_{Guid.NewGuid():N}";
        await using var stream = new MemoryStream(bytes);
        var result = await _cloudinary.UploadAsync(new ImageUploadParams
        {
            File = new FileDescription($"{stem}{ext}", stream),
            PublicId = publicId,
            Type = "private",
            Overwrite = true,
            Invalidate = true
        }, ct);

        if (result.Error != null)
            throw new InvalidOperationException($"Cloudinary private upload failed: {result.Error.Message}");

        return $"cld-private:{result.PublicId ?? publicId}";
    }

    public async Task<(Stream Stream, string ContentType)?> OpenPrivateImageAsync(
        string storedRef,
        CancellationToken ct = default)
    {
        const string prefix = "cld-private:";
        if (_cloudinary == null || string.IsNullOrWhiteSpace(storedRef) || !storedRef.StartsWith(prefix, StringComparison.Ordinal))
            return null;

        var publicId = storedRef[prefix.Length..];
        if (string.IsNullOrWhiteSpace(publicId))
            return null;

        var expiresAt = DateTimeOffset.UtcNow.AddMinutes(2).ToUnixTimeSeconds();
        var signedUrl = _cloudinary.Api.UrlImgUp
            .Type("private")
            .Signed(true)
            .BuildUrl(publicId);

        var client = _httpClientFactory.CreateClient();
        if (!string.IsNullOrWhiteSpace(signedUrl))
        {
            using var response = await client.GetAsync(signedUrl, ct);
            if (response.IsSuccessStatusCode)
            {
                var ms = new MemoryStream();
                await response.Content.CopyToAsync(ms, ct);
                ms.Position = 0;
                var contentType = response.Content.Headers.ContentType?.MediaType ?? "image/jpeg";
                return (ms, contentType);
            }
        }

        var downloadUrl = _cloudinary.DownloadPrivate(publicId, attachment: false, format: "jpg", type: "private", expiresAt: expiresAt);
        if (string.IsNullOrWhiteSpace(downloadUrl))
            return null;

        using var fallbackResponse = await client.GetAsync(downloadUrl, ct);
        if (!fallbackResponse.IsSuccessStatusCode)
            return null;

        var fallbackMs = new MemoryStream();
        await fallbackResponse.Content.CopyToAsync(fallbackMs, ct);
        fallbackMs.Position = 0;
        var fallbackType = fallbackResponse.Content.Headers.ContentType?.MediaType ?? "image/jpeg";
        return (fallbackMs, fallbackType);
    }

    public async Task DeletePrivateImageAsync(string? storedRef)
    {
        const string prefix = "cld-private:";
        if (_cloudinary == null || string.IsNullOrWhiteSpace(storedRef) || !storedRef.StartsWith(prefix, StringComparison.Ordinal))
            return;

        var publicId = storedRef[prefix.Length..];
        if (string.IsNullOrWhiteSpace(publicId))
            return;

        try
        {
            var result = await _cloudinary.DestroyAsync(new DeletionParams(publicId)
            {
                ResourceType = ResourceType.Image,
                Type = "private",
                Invalidate = true
            });
            if (result.Error != null)
                _logger.LogWarning("Cloudinary private delete failed for {PublicId}: {Message}", publicId, result.Error.Message);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not delete private Cloudinary asset {PublicId}", publicId);
        }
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
