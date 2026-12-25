using System.Text.Json;
using System.Text.RegularExpressions;

namespace SimiMobBackend.Api.Services;

/// <summary>Understands the many shapes of a YouTube link and builds the safe URLs the site uses.</summary>
public static partial class YouTube
{
    [GeneratedRegex("^[A-Za-z0-9_-]{11}$")]
    private static partial Regex IdPattern();

    private static readonly string[] Hosts =
        ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"];

    /// <summary>The 11-character video id of a watch / youtu.be / embed / shorts / live link, or null.</summary>
    public static string? ExtractId(string? value)
    {
        var text = (value ?? "").Trim();
        if (text.Length == 0 || text.Length > 300) return null;
        if (!text.Contains("://")) text = "https://" + text;
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https")) return null;

        var host = uri.Host.ToLowerInvariant();
        string? candidate = null;
        if (host is "youtu.be" or "www.youtu.be")
        {
            candidate = uri.AbsolutePath.Trim('/').Split('/')[0];
        }
        else if (Hosts.Contains(host))
        {
            var segments = uri.AbsolutePath.Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries);
            if (segments.Length >= 2 && segments[0] is "embed" or "shorts" or "live" or "v") candidate = segments[1];
            else if (segments is ["watch"]) candidate = QueryValue(uri.Query, "v");
        }
        return candidate is not null && IdPattern().IsMatch(candidate) ? candidate : null;
    }

    public static string WatchUrl(string id) => $"https://www.youtube.com/watch?v={id}";

    public static string Thumbnail(string id) => $"https://i.ytimg.com/vi/{id}/hqdefault.jpg";

    private static string? QueryValue(string query, string name)
    {
        foreach (var pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = pair.Split('=', 2);
            if (parts[0] == name && parts.Length == 2) return Uri.UnescapeDataString(parts[1]);
        }
        return null;
    }
}

/// <summary>Looks up a video title through YouTube's public oEmbed endpoint (best effort, host is fixed).</summary>
public class YouTubeInfoService(HttpClient http, ILogger<YouTubeInfoService> logger)
{
    public async Task<string?> TitleAsync(string id, CancellationToken ct = default)
    {
        try
        {
            // Only the validated 11-character id is interpolated: the caller cannot steer the request elsewhere.
            var url = $"https://www.youtube.com/oembed?format=json&url={Uri.EscapeDataString(YouTube.WatchUrl(id))}";
            using var response = await http.GetAsync(url, ct);
            if (!response.IsSuccessStatusCode) return null;
            using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            return json.RootElement.TryGetProperty("title", out var title) && title.ValueKind == JsonValueKind.String
                ? title.GetString()
                : null;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            logger.LogWarning("YouTube oEmbed lookup failed: {Message}", ex.Message);
            return null;
        }
    }
}
