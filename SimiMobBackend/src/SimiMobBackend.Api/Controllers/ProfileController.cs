using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SimiMobBackend.Api.Dtos;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Security;
using SimiMobBackend.Api.Services;
using SimiMobBackend.Api.Validation;

namespace SimiMobBackend.Api.Controllers;

/// <summary>The signed-in user's own profile: display name and picture (nobody else's).</summary>
[Route("api/profile")]
[Authorize]
public class ProfileController(AuthService auth, FileStorage storage) : ApiControllerBase
{
    [HttpPut("name")]
    public async Task<IActionResult> SetName([FromBody] NameRequest? body, CancellationToken ct)
    {
        var name = Validators.DisplayName(body?.Name);
        if (name is null) return Error(400, "El nombre necesita al menos 2 caracteres.");
        await auth.SetNameAsync(User.UserId(), name, ct);
        return NoContent();
    }

    [HttpGet("avatar")]
    public async Task<IActionResult> GetAvatar(CancellationToken ct)
    {
        var stored = await auth.GetAvatarFileAsync(User.UserId(), ct);
        var bytes = stored is null ? null : await storage.ReadAsync(stored, ct);
        if (bytes is null) return Error(404, "Sin imagen.");

        var mime = stored!.EndsWith(".png") ? "image/png" : stored.EndsWith(".webp") ? "image/webp" : "image/jpeg";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
        NoStore();
        return File(bytes, mime);
    }

    [HttpPut("avatar")]
    [RequestSizeLimit(FileStorage.MaxAvatarBytes + 100_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = FileStorage.MaxAvatarBytes + 100_000)]
    public async Task<IActionResult> SetAvatar(IFormFile? file, CancellationToken ct)
    {
        const string invalid = "Imagen no válida. Usa PNG, JPG o WEBP de hasta 2 MB.";
        if (file is null || file.Length is 0 or > FileStorage.MaxAvatarBytes) return Error(400, invalid);

        using var memory = new MemoryStream();
        await file.CopyToAsync(memory, ct);
        var bytes = memory.ToArray();
        var check = FileStorage.Check(file.FileName, bytes, FileKinds.Cover, FileStorage.MaxAvatarBytes);
        if (check is null) return Error(400, invalid);

        var userId = User.UserId();
        var previous = await auth.GetAvatarFileAsync(userId, ct);
        var stored = await storage.StoreAsync(bytes, check.Ext == "jpeg" ? "jpg" : check.Ext, ct);
        await auth.SetAvatarFileAsync(userId, stored.StoredName, ct);
        storage.Remove(previous);
        return NoContent();
    }

    [HttpDelete("avatar")]
    public async Task<IActionResult> RemoveAvatar(CancellationToken ct)
    {
        var userId = User.UserId();
        var previous = await auth.GetAvatarFileAsync(userId, ct);
        await auth.SetAvatarFileAsync(userId, null, ct);
        storage.Remove(previous);
        return NoContent();
    }
}
