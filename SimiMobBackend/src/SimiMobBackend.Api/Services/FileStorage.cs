using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using SimiMobBackend.Api.Entities;
using SimiMobBackend.Api.Options;

namespace SimiMobBackend.Api.Services;

public record UploadRule(string Ext, string Mime, byte[][]? Magic, string[] Kinds, bool Inline);

public record UploadCheck(string Mime, string Ext, bool Inline);

/// <summary>Disk storage for avatars, covers and course material, with strict type checks.</summary>
public partial class FileStorage(IOptions<StorageOptions> options)
{
    public const long MaxUploadBytes = 25 * 1024 * 1024;
    public const long MaxAvatarBytes = 2 * 1024 * 1024;

    private static readonly UploadRule[] Rules =
    [
        new("png", "image/png", [[0x89, 0x50, 0x4e, 0x47]], [FileKinds.Cover, FileKinds.Resource], true),
        new("jpg", "image/jpeg", [[0xff, 0xd8, 0xff]], [FileKinds.Cover, FileKinds.Resource], true),
        new("jpeg", "image/jpeg", [[0xff, 0xd8, 0xff]], [FileKinds.Cover, FileKinds.Resource], true),
        new("webp", "image/webp", [[0x52, 0x49, 0x46, 0x46]], [FileKinds.Cover, FileKinds.Resource], true),
        new("pdf", "application/pdf", [[0x25, 0x50, 0x44, 0x46]], [FileKinds.Resource], false),
        new("zip", "application/zip", [[0x50, 0x4b, 0x03, 0x04]], [FileKinds.Resource], false),
        new("txt", "text/plain; charset=utf-8", null, [FileKinds.Resource], false),
    ];

    [GeneratedRegex(@"^[0-9a-f-]{36}\.[a-z]{3,4}$")]
    private static partial Regex StoredNamePattern();

    private string Root => Path.GetFullPath(options.Value.Path);

    public static UploadRule? RuleFor(string mime) => Rules.FirstOrDefault(r => r.Mime == mime);

    /// <summary>The type comes from the extension allowlist AND the first bytes, never from the browser's Content-Type.</summary>
    public static UploadCheck? Check(string originalName, byte[] bytes, string kind, long maxBytes = MaxUploadBytes)
    {
        if (bytes.Length == 0 || bytes.Length > maxBytes) return null;
        var ext = Path.GetExtension(originalName).TrimStart('.').ToLowerInvariant();
        var rule = Rules.FirstOrDefault(r => r.Ext == ext && r.Kinds.Contains(kind));
        if (rule is null) return null;
        if (rule.Magic is not null && !rule.Magic.Any(sig => bytes.Length >= sig.Length && bytes.AsSpan(0, sig.Length).SequenceEqual(sig))) return null;
        return new UploadCheck(rule.Mime, rule.Ext, rule.Inline);
    }

    /// <summary>A display name that cannot carry a path or header-breaking characters.</summary>
    public static string SafeName(string name)
    {
        var baseName = Path.GetFileName(name.Replace('\\', '/'));
        var cleaned = Regex.Replace(baseName, @"[^\w.\- ()]+", "_");
        if (cleaned.Length > 120) cleaned = cleaned[..120];
        return cleaned.Length == 0 ? "archivo" : cleaned;
    }

    public async Task<(Guid Id, string StoredName)> StoreAsync(byte[] bytes, string ext, CancellationToken ct = default)
    {
        var id = Guid.NewGuid();
        var storedName = $"{id}.{ext}";
        Directory.CreateDirectory(Root);
        await File.WriteAllBytesAsync(Path.Combine(Root, storedName), bytes, ct);
        return (id, storedName);
    }

    public async Task<byte[]?> ReadAsync(string storedName, CancellationToken ct = default)
    {
        // Stored names are generated here (uuid.ext); anything else is rejected.
        if (!StoredNamePattern().IsMatch(storedName)) return null;
        var path = Path.Combine(Root, storedName);
        return File.Exists(path) ? await File.ReadAllBytesAsync(path, ct) : null;
    }

    public void Remove(string? storedName)
    {
        if (storedName is null || !StoredNamePattern().IsMatch(storedName)) return;
        File.Delete(Path.Combine(Root, storedName));
    }
}
