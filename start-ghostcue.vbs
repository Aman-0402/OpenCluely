' Detached launcher for GhostCue (run from source). Point a desktop shortcut at this file.
' It finds the project folder from its own location, so moving the repo does not break it.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
exe = dir & "\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Then
  MsgBox "GhostCue's dependencies are missing." & vbCrLf & vbCrLf & "Open a terminal in:" & vbCrLf & dir & vbCrLf & "and run: npm install", 48, "GhostCue"
  WScript.Quit 1
End If
sh.Run """" & exe & """ .", 0, False
