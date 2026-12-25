namespace SimiMobBackend.Api.Services;

/// <summary>A named limit: at most <see cref="Limit"/> hits per <see cref="Window"/>.</summary>
public sealed record RateRule(string Name, int Limit, TimeSpan Window);

public static class RateRules
{
    public static readonly RateRule Register = new("register", 5, TimeSpan.FromHours(1));
    public static readonly RateRule LoginIp = new("login-ip", 15, TimeSpan.FromMinutes(10));
    public static readonly RateRule LoginEmail = new("login-email", 6, TimeSpan.FromMinutes(10));
    public static readonly RateRule ForgotIp = new("forgot-ip", 5, TimeSpan.FromHours(1));
    public static readonly RateRule ForgotEmail = new("forgot-email", 3, TimeSpan.FromHours(1));
    public static readonly RateRule Reset = new("reset", 10, TimeSpan.FromHours(1));
    public static readonly RateRule AuthOverall = new("auth-all", 200, TimeSpan.FromMinutes(10));
    public static readonly RateRule InquiryIp = new("inquiry-ip", 5, TimeSpan.FromMinutes(10));
    public static readonly RateRule InquiryOverall = new("inquiry-all", 60, TimeSpan.FromMinutes(10));
    public static readonly RateRule VisitIp = new("visit-ip", 3, TimeSpan.FromHours(1));
    public static readonly RateRule VisitOverall = new("visit-all", 100, TimeSpan.FromHours(1));
    public static readonly RateRule ChatIp = new("chat-ip", 10, TimeSpan.FromMinutes(1));
    public static readonly RateRule ChatOverall = new("chat-all", 60, TimeSpan.FromMinutes(1));
}

/// <summary>
/// In-memory sliding window. Enough for a single API instance; the "overall" rules are the cost ceiling
/// in case the visitor key can be spoofed.
/// </summary>
public class RateLimitService(TimeProvider clock)
{
    private readonly Dictionary<string, List<DateTimeOffset>> _hits = new();
    private readonly object _gate = new();

    /// <summary>Returns true and counts the hit when the key is still under the rule's limit.</summary>
    public bool TryAcquire(RateRule rule, string key)
    {
        var now = clock.GetUtcNow();
        var id = $"{rule.Name}|{key}";
        lock (_gate)
        {
            Sweep(now);
            var recent = _hits.TryGetValue(id, out var list) ? list.Where(t => now - t < rule.Window).ToList() : [];
            if (recent.Count >= rule.Limit)
            {
                _hits[id] = recent;
                return false;
            }
            recent.Add(now);
            _hits[id] = recent;
            _windows[rule.Name] = rule.Window;
            return true;
        }
    }

    private readonly Dictionary<string, TimeSpan> _windows = new();

    // Drops keys whose newest hit is already out of their window, so the table cannot grow forever.
    private void Sweep(DateTimeOffset now)
    {
        if (_hits.Count < 2000) return;
        foreach (var (id, list) in _hits.ToList())
        {
            var name = id[..id.IndexOf('|')];
            var window = _windows.GetValueOrDefault(name, TimeSpan.FromHours(1));
            if (list.Count == 0 || now - list[^1] >= window) _hits.Remove(id);
        }
    }
}
