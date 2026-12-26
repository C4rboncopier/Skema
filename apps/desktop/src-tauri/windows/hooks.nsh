; What Skema adds to Tauri's installer script: its own window, and what to do at the end.
!include "${__FILEDIR__}\setup\window.nsh"

; Go on to the last page by itself; it says that all went well.
!macro NSIS_HOOK_POSTINSTALL
  ${If} $PassiveMode != 1
  ${AndIfNot} ${Silent}
    ${If} $SkChecked = 1
      Call CreateOrUpdateDesktopShortcut
    ${EndIf}
    SetAutoClose true
  ${EndIf}
!macroend

; Skema keeps downloaded compilers (arduino cores, Zig) and build folders in %LOCALAPPDATA%\Skema
; because of Windows' 260-character path limit. They go with the settings, when that box is ticked;
; silent and passive uninstalls (an update) keep them.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    RMDir /r "$LOCALAPPDATA\Skema"
  ${EndIf}
  SetAutoClose true
!macroend
