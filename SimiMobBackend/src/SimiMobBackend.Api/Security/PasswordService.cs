using Microsoft.AspNetCore.Identity;
using SimiMobBackend.Api.Entities;

namespace SimiMobBackend.Api.Security;

/// <summary>
/// Password hashing with ASP.NET Core's <see cref="PasswordHasher{TUser}"/> (PBKDF2, HMAC-SHA512, 100k+ iterations,
/// random salt, versioned format so the cost can be raised later).
/// </summary>
public class PasswordService
{
    private static readonly User Nobody = new();
    private readonly PasswordHasher<User> _hasher = new();

    // Verified against when the account does not exist, so response time does not reveal registered emails.
    private readonly string _dummyHash;

    public PasswordService() => _dummyHash = _hasher.HashPassword(Nobody, Guid.NewGuid().ToString("N"));

    public string Hash(string password) => _hasher.HashPassword(Nobody, password);

    public bool Verify(string? storedHash, string password)
    {
        var result = _hasher.VerifyHashedPassword(Nobody, storedHash ?? _dummyHash, password);
        return storedHash is not null && result != PasswordVerificationResult.Failed;
    }
}
