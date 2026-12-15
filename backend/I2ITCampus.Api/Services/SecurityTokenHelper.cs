using System.Security.Cryptography;
using System.Text;

namespace I2ITCampus.Api.Services;

public static class SecurityTokenHelper
{
    public static string GenerateSecureToken(int numBytes = 32)
    {
        var bytes = RandomNumberGenerator.GetBytes(numBytes);
        return Convert.ToBase64String(bytes)
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');
    }

    public static string Sha256Hex(string raw)
    {
        var bytes = Encoding.UTF8.GetBytes(raw ?? string.Empty);
        var hash = SHA256.HashData(bytes);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    public static bool ConstantTimeEquals(string? a, string? b)
    {
        if (string.IsNullOrEmpty(a) || string.IsNullOrEmpty(b)) return false;
        var bytesA = Encoding.UTF8.GetBytes(a);
        var bytesB = Encoding.UTF8.GetBytes(b);
        return bytesA.Length == bytesB.Length &&
               CryptographicOperations.FixedTimeEquals(bytesA, bytesB);
    }

    public static string NewId(string prefix)
    {
        var rand = Convert.ToHexString(RandomNumberGenerator.GetBytes(4)).ToUpperInvariant();
        return $"{prefix}-{DateTime.UtcNow:yyMMdd}-{rand}";
    }

    public static string NormalizeId(string? value)
        => (value ?? string.Empty).Trim().ToUpperInvariant();
}
