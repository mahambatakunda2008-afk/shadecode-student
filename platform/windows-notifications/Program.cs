using System.Globalization;
using System.Text.Json;
using Microsoft.Windows.AppNotifications.Builder;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

namespace Shadecode.WindowsNotifications;

internal static class Program
{
    private const string NotificationGroup = "study";

    private static int Main(string[] args)
    {
        try
        {
            if (args.Length == 0 || args[0] is "--help" or "help")
            {
                PrintUsage();
                return 0;
            }

            if (args[0] == "self-test")
            {
                var payload = new AppNotificationBuilder()
                    .AddText("Shadecode Student")
                    .AddText("Notification bridge self-test")
                    .BuildNotification()
                    .Payload;
                var document = new XmlDocument();
                document.LoadXml(payload);
                Console.WriteLine(JsonSerializer.Serialize(new
                {
                    ok = true,
                    operation = "content-self-test",
                    hasToastPayload = !string.IsNullOrWhiteSpace(document.GetXml())
                }));
                return 0;
            }

            if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 19041))
                throw new PlatformNotSupportedException("Windows 10 version 2004 or later is required.");

            return args[0] switch
            {
                "schedule" => Schedule(ToastNotificationManager.CreateToastNotifier(), args),
                "cancel" => Cancel(ToastNotificationManager.CreateToastNotifier(), args),
                "list" => List(ToastNotificationManager.CreateToastNotifier()),
                "was-delivered" => WasDelivered(args),
                "package-smoke" => PackageSmoke(args),
                _ => throw new ArgumentException("Unknown command.")
            };
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(JsonSerializer.Serialize(new { ok = false, error = error.Message }));
            return 1;
        }
    }

    private static int Schedule(ToastNotifier notifier, string[] args)
    {
        if (args.Length != 4)
            throw new ArgumentException("schedule requires: <opaque-tag> <title> <ISO-8601-time>");

        var tag = ValidateTag(args[1]);
        var title = args[2].Trim();
        if (title.Length is 0 or > 180)
            throw new ArgumentException("Notification title must contain 1 to 180 characters.");

        if (!DateTimeOffset.TryParse(args[3], CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var delivery))
            throw new ArgumentException("Delivery time must be ISO-8601.");

        if (delivery <= DateTimeOffset.Now.AddSeconds(5))
            throw new ArgumentException("Scheduled delivery must be at least five seconds in the future.");
        if (delivery > DateTimeOffset.Now.AddDays(365))
            throw new ArgumentException("Scheduled delivery cannot be more than 365 days away.");

        CancelMatching(notifier, tag);
        ToastNotificationManager.History.Remove(tag, NotificationGroup);

        var payload = new AppNotificationBuilder()
            .AddText("Shadecode Student")
            .AddText(title)
            .BuildNotification()
            .Payload;

        var xml = new XmlDocument();
        xml.LoadXml(payload);

        var scheduled = new ScheduledToastNotification(xml, delivery)
        {
            Tag = tag,
            Group = NotificationGroup,
            ExpirationTime = delivery.AddMinutes(5)
        };

        notifier.AddToSchedule(scheduled);
        Console.WriteLine(JsonSerializer.Serialize(new
        {
            ok = true,
            operation = "scheduled",
            tag,
            deliveryTime = delivery.ToString("O", CultureInfo.InvariantCulture)
        }));
        return 0;
    }

    private static int Cancel(ToastNotifier notifier, string[] args)
    {
        if (args.Length != 2)
            throw new ArgumentException("cancel requires: <opaque-tag>");

        var tag = ValidateTag(args[1]);
        var removed = CancelMatching(notifier, tag);
        ToastNotificationManager.History.Remove(tag, NotificationGroup);
        Console.WriteLine(JsonSerializer.Serialize(new { ok = true, operation = "cancelled", tag, removed }));
        return 0;
    }

    private static int List(ToastNotifier notifier)
    {
        var scheduled = notifier.GetScheduledToastNotifications()
            .Where(item => item.Group == NotificationGroup)
            .Select(item => new
            {
                tag = item.Tag,
                deliveryTime = item.DeliveryTime.ToString("O", CultureInfo.InvariantCulture)
            })
            .ToArray();

        Console.WriteLine(JsonSerializer.Serialize(new { ok = true, scheduled }));
        return 0;
    }

    private static int PackageSmoke(string[] args)
    {
        if (args.Length != 2)
            throw new ArgumentException("package-smoke requires a result-file path.");

        var resultPath = args[1];
        try
        {
            var notifier = ToastNotificationManager.CreateToastNotifier();
            var tag = "CI" + Guid.NewGuid().ToString("N")[..14];
            var payload = new AppNotificationBuilder()
                .AddText("Shadecode Student")
                .AddText("Packaged notification bridge smoke test")
                .BuildNotification()
                .Payload;
            var xml = new XmlDocument();
            xml.LoadXml(payload);
            var delivery = DateTimeOffset.Now.AddMinutes(1);
            var scheduled = new ScheduledToastNotification(xml, delivery)
            {
                Tag = tag,
                Group = NotificationGroup,
                ExpirationTime = delivery.AddMinutes(5)
            };

            notifier.AddToSchedule(scheduled);
            var registered = notifier.GetScheduledToastNotifications()
                .Any(item => item.Tag == tag && item.Group == NotificationGroup);
            if (!registered)
                throw new InvalidOperationException("Windows did not retain the scheduled notification.");

            notifier.RemoveFromSchedule(scheduled);
            var remainsScheduled = notifier.GetScheduledToastNotifications()
                .Any(item => item.Tag == tag && item.Group == NotificationGroup);
            ToastNotificationManager.History.Remove(tag, NotificationGroup);
            if (remainsScheduled)
                throw new InvalidOperationException("Windows did not remove the scheduled notification.");

            var result = new
            {
                ok = true,
                operation = "package-identity-schedule-cancel",
                scheduleRegistered = registered,
                cancellationConfirmed = !remainsScheduled
            };
            var json = JsonSerializer.Serialize(result);
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(resultPath))!);
            File.WriteAllText(resultPath, json);
            Console.WriteLine(json);
            return 0;
        }
        catch (Exception error)
        {
            var json = JsonSerializer.Serialize(new { ok = false, error = error.Message });
            File.WriteAllText(resultPath, json);
            throw;
        }
    }

    private static int WasDelivered(string[] args)
    {
        if (args.Length != 2)
            throw new ArgumentException("was-delivered requires: <opaque-tag>");

        var tag = ValidateTag(args[1]);
        var delivered = ToastNotificationManager.History.GetHistory()
            .Any(item => item.Group == NotificationGroup && item.Tag == tag);
        Console.WriteLine(JsonSerializer.Serialize(new { ok = true, operation = "delivery-status", tag, delivered }));
        return 0;
    }

    private static int CancelMatching(ToastNotifier notifier, string tag)
    {
        var matches = notifier.GetScheduledToastNotifications()
            .Where(item => item.Group == NotificationGroup && item.Tag == tag)
            .ToArray();
        foreach (var item in matches)
            notifier.RemoveFromSchedule(item);
        return matches.Length;
    }

    private static string ValidateTag(string value)
    {
        if (value.Length is < 1 or > 16 ||
            value.Any(character => !char.IsAsciiLetterOrDigit(character)))
            throw new ArgumentException("The notification tag must be 1 to 16 ASCII letters or digits.");
        return value;
    }

    private static void PrintUsage()
    {
        Console.WriteLine("Shadecode Windows notification bridge");
        Console.WriteLine("  schedule <opaque-tag> <title> <ISO-8601-time>");
        Console.WriteLine("  cancel <opaque-tag>");
        Console.WriteLine("  list");
        Console.WriteLine("  self-test");
        Console.WriteLine("  was-delivered <opaque-tag>");
        Console.WriteLine("  package-smoke <result-file-path>");
    }
}
