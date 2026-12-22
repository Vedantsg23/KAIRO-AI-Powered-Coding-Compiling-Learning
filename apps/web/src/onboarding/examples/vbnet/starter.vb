' Welcome to Visual Basic .NET! Press Run (Ctrl+Enter) to compile and run this program.
Module Program
    Sub Main()
        Dim marks() As Integer = {72, 88, 95, 64, 81}
        Dim total As Integer = marks.Sum()

        Console.WriteLine("Total: " & total)
        Console.WriteLine("Average: " & (total / marks.Length).ToString("F1"))
        For Each mark In marks
            If mark >= 70 Then Console.WriteLine("Passed: " & mark)
        Next
    End Sub
End Module
