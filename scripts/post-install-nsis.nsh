; GhostCue installer hooks.
;
; Local Whisper speech-to-text needs Python 3.10+. If it is missing, ask the
; user for permission and install Python 3.12 for the current user only
; (no admin rights needed). The Whisper venv + pip packages themselves are
; created by the in-app onboarding wizard on first launch, with live progress.
; Skipping the prompt is fine: Azure Speech / typed chat work without Python.

!define PYTHON_VERSION "3.12.8"
!define PYTHON_URL "https://www.python.org/ftp/python/${PYTHON_VERSION}/python-${PYTHON_VERSION}-amd64.exe"

!macro customInstall
  IfSilent oc_py_done

  ; Already have Python >= 3.10? (py launcher first, then plain python)
  nsExec::ExecToStack 'cmd /c py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)"'
  Pop $0
  Pop $1
  StrCmp $0 "0" oc_py_done
  nsExec::ExecToStack 'cmd /c python -c "import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)"'
  Pop $0
  Pop $1
  StrCmp $0 "0" oc_py_done

  MessageBox MB_YESNO|MB_ICONQUESTION "GhostCue uses Python 3.10+ for local speech recognition (Whisper).$\r$\n$\r$\nPython was not found on this PC. Download and install Python ${PYTHON_VERSION} now?$\r$\n$\r$\n- Installs for your user only (no admin needed)$\r$\n- Downloads about 25 MB from python.org$\r$\n- Adds Python to your PATH$\r$\n$\r$\nChoose No to skip. You can install Python later, or use Azure Speech instead." IDNO oc_py_done

  DetailPrint "Downloading Python ${PYTHON_VERSION}..."
  nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $$ProgressPreference = $\'SilentlyContinue$\'; Invoke-WebRequest -UseBasicParsing -Uri ${PYTHON_URL} -OutFile $\'$TEMP\ghostcue-python-setup.exe$\'"'
  Pop $0
  StrCmp $0 "0" +3
  MessageBox MB_OK|MB_ICONEXCLAMATION "Could not download Python (exit code $0). Check your internet connection and install Python 3.10+ from python.org later."
  Goto oc_py_done

  DetailPrint "Installing Python ${PYTHON_VERSION}..."
  ExecWait '"$TEMP\ghostcue-python-setup.exe" /passive InstallAllUsers=0 PrependPath=1 Include_launcher=1 Include_test=0 Include_doc=0' $0
  Delete "$TEMP\ghostcue-python-setup.exe"
  StrCmp $0 "0" +2
  MessageBox MB_OK|MB_ICONEXCLAMATION "Python setup did not finish (exit code $0). Install Python 3.10+ from python.org later to use local Whisper."

  oc_py_done:

  ; Microsoft Visual C++ runtime: PyTorch (used by Whisper) fails to load
  ; without it. Check the registry, ask first, then install quietly.
  IfSilent oc_vc_done
  SetRegView 64
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
  SetRegView lastused
  IntCmp $0 1 oc_vc_done oc_vc_ask oc_vc_ask

  oc_vc_ask:
  MessageBox MB_YESNO|MB_ICONQUESTION "GhostCue's speech recognition needs the Microsoft Visual C++ runtime, which was not found on this PC.$\r$\n$\r$\nDownload and install it now?$\r$\n$\r$\n- Official Microsoft package, about 25 MB$\r$\n- Windows will ask for administrator permission$\r$\n$\r$\nChoose No to skip. Speech recognition may not start without it." IDNO oc_vc_done

  DetailPrint "Downloading the Visual C++ runtime..."
  nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; $$ProgressPreference = $\'SilentlyContinue$\'; Invoke-WebRequest -UseBasicParsing -Uri https://aka.ms/vs/17/release/vc_redist.x64.exe -OutFile $\'$TEMP\ghostcue-vcredist.exe$\'"'
  Pop $0
  StrCmp $0 "0" +3
  MessageBox MB_OK|MB_ICONEXCLAMATION "Could not download the Visual C++ runtime (exit code $0). Install it later from https://aka.ms/vs/17/release/vc_redist.x64.exe"
  Goto oc_vc_done

  DetailPrint "Installing the Visual C++ runtime..."
  ExecWait '"$TEMP\ghostcue-vcredist.exe" /install /passive /norestart' $0
  Delete "$TEMP\ghostcue-vcredist.exe"

  oc_vc_done:
!macroend

!macro customUnInstall
!macroend
