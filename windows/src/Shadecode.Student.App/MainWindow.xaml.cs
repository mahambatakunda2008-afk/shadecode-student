using Microsoft.UI.Xaml;

namespace Shadecode.Student.App;

public sealed partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        RootFrame.Navigate(typeof(MainPage));
    }
}
