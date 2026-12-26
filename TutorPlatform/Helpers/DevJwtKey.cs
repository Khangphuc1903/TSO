using System.Security.Cryptography;

namespace TutorPlatform.Helpers;

/// <summary>
/// Khóa JWT chỉ dùng khi phát triển. Mỗi máy tự sinh một khóa ngẫu nhiên và lưu trong hồ sơ người dùng,
/// nên clone về là chạy được, không bị đăng xuất mỗi lần khởi động lại, và không có khóa nào trong git.
/// </summary>
public static class DevJwtKey
{
    public static string GetOrCreate()
    {
        var dir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TutorPlatform");
        var file = Path.Combine(dir, "dev-jwt.key");
        if (File.Exists(file))
        {
            var saved = File.ReadAllText(file).Trim();
            if (saved.Length >= 32) return saved;
        }

        var key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48));
        Directory.CreateDirectory(dir);
        File.WriteAllText(file, key);
        return key;
    }
}
