using Microsoft.UI.Xaml.Controls;
using Shadecode.Student.Core.Navigation;

namespace Shadecode.Student.App;

public sealed partial class MainPage : Page
{
    public MainPage()
    {
        InitializeComponent();
        AppNavigation.SelectedItem = AppNavigation.MenuItems[0];
        UpdatePage(StudentDestination.Home);
    }

    private void OnNavigationSelectionChanged(
        NavigationView sender,
        NavigationViewSelectionChangedEventArgs args)
    {
        if (args.SelectedItem is not NavigationViewItem item ||
            item.Tag is not string tag ||
            !Enum.TryParse(tag, out StudentDestination destination))
        {
            return;
        }

        UpdatePage(destination);
    }

    private void UpdatePage(StudentDestination destination)
    {
        PageTitle.Text = destination switch
        {
            StudentDestination.ExamSimulation => "Exam simulation",
            StudentDestination.StudyPlan => "Study plan",
            StudentDestination.PastPapers => "Past papers",
            _ => destination.ToString()
        };

        PageDescription.Text = destination == StudentDestination.Home
            ? "Your learning workspace. This native Windows foundation is being built."
            : $"{PageTitle.Text} will be implemented as a native, offline-first feature.";
    }
}
