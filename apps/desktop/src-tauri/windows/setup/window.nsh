; Skema's own setup window: one screen to start, one while it works, one when it is done, for
; installing and for removing. It replaces only the pages of the Modern UI that Tauri's installer
; script uses, by giving their macros a new body. Everything that copies, registers or removes files
; is still Tauri's.
;
; Sizes are in pixels at 100 % and scaled to the screen. The pictures come from
; tools/installer-art.mjs, which draws them at five scales.

!define SK_DIR "${__FILEDIR__}"
!define SK_APP "14161F"
!define SK_PANEL "1C1F2B"
!define SK_TEXT "F1F2F7"
!define SK_MUTE "A4AABD"
!define SK_ERROR "FF9A9C"
!define SK_WIDTH 680
!define SK_HEIGHT 400
; The pages are the left half, below the logo.
!define SK_PAGE_TOP 92
!define SK_PAGE_WIDTH 340
!define SK_PAGE_HEIGHT 308

; First in the file, so the window opens before the rest is unpacked.
ReserveFile "${SK_DIR}\regular.ttf"
ReserveFile "${SK_DIR}\bold.ttf"
ReserveFile "${SK_DIR}\art\100\*.bmp"
ReserveFile "${SK_DIR}\art\125\*.bmp"
ReserveFile "${SK_DIR}\art\150\*.bmp"
ReserveFile "${SK_DIR}\art\175\*.bmp"
ReserveFile "${SK_DIR}\art\200\*.bmp"
ReserveFile /plugin nsDialogs.dll
ReserveFile /plugin System.dll

!define MUI_ICON "${TAURIDIR}\icons\icon.ico"
!define MUI_UNICON "${TAURIDIR}\icons\icon.ico"
!define MUI_CUSTOMFUNCTION_GUIINIT SkInit
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.SkInit

Var SkDpi
Var SkTitleFont
Var SkTextFont
Var SkSmallFont
Var SkPage
Var SkX
Var SkY
Var SkW
Var SkH
Var SkNew ; the last control made
Var SkImage

; Pictures that change when pointed at, focused or ticked: the control, its picture, what it shows now
Var SkMain
Var SkMainArt
Var SkMainShown
Var SkMainText
Var SkSide
Var SkSideArt
Var SkSideShown
Var SkCheck
Var SkCheckShown
Var SkCheckTop

Var SkFolder
Var SkError
Var SkChecked
Var SkMode ; install, update, reinstall or older
Var SkOldVersion
Var SkOpen ; open Skema at the end
Var SkSavedPassive
Var SkSavedUpdate

; ---- Sizes and controls

!macro SkScale VALUE OUT
  IntOp ${OUT} ${VALUE} * $SkDpi
  IntOp ${OUT} ${OUT} + 48
  IntOp ${OUT} ${OUT} / 96
!macroend

!macro SkRect X Y W H
  !insertmacro SkScale ${X} $SkX
  !insertmacro SkScale ${Y} $SkY
  !insertmacro SkScale ${W} $SkW
  !insertmacro SkScale ${H} $SkH
!macroend

!macro SkText X Y W H FONT COLOUR TEXT
  !insertmacro SkRect ${X} ${Y} ${W} ${H}
  nsDialogs::CreateControl STATIC ${DEFAULT_STYLES}|${SS_NOTIFY}|${SS_NOPREFIX} 0 $SkX $SkY $SkW $SkH "${TEXT}"
  Pop $SkNew
  SendMessage $SkNew ${WM_SETFONT} ${FONT} 1
  SetCtlColors $SkNew "${COLOUR}" "${SK_APP}"
!macroend

; Puts a picture on a control ($SkNew style) and frees the one it had.
!macro SkShow HWND MESSAGE NAME W H
  !insertmacro SkRect 0 0 ${W} ${H}
  System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\${NAME}.bmp", i 0, i $SkW, i $SkH, i 0x10) p .s'
  Pop $SkImage
  SendMessage ${HWND} ${MESSAGE} 0 $SkImage $SkImage
  ${If} $SkImage P<> 0
    System::Call 'gdi32::DeleteObject(p $SkImage)'
  ${EndIf}
!macroend

!macro SkPicture X Y W H NAME
  !insertmacro SkRect ${X} ${Y} ${W} ${H}
  nsDialogs::CreateControl STATIC ${DEFAULT_STYLES}|${SS_BITMAP} 0 $SkX $SkY $SkW $SkH ""
  Pop $SkNew
  !insertmacro SkShow $SkNew ${STM_SETIMAGE} "${NAME}" ${W} ${H}
!macroend

; A real Windows button, for the keyboard and screen readers, that shows a picture. Windows draws a
; frame around it; the button is 4 px larger than the picture on each side and that edge is cut off.
!macro SkButton X Y W H STYLE TEXT
  !insertmacro SkRect ${X} ${Y} ${W} ${H}
  IntOp $SkX $SkX - 4
  IntOp $SkY $SkY - 4
  IntOp $SkW $SkW + 8
  IntOp $SkH $SkH + 8
  nsDialogs::CreateControl BUTTON ${DEFAULT_STYLES}|${WS_TABSTOP}|${BS_BITMAP}|${STYLE} 0 $SkX $SkY $SkW $SkH "${TEXT}"
  Pop $SkNew
  IntOp $SkW $SkW - 4
  IntOp $SkH $SkH - 4
  System::Call 'gdi32::CreateRectRgn(i 4, i 4, i $SkW, i $SkH) p .s'
  Pop $SkImage
  System::Call 'user32::SetWindowRgn(p $SkNew, p $SkImage, i 1)'
!macroend

; Shows NAME, NAME-hover or NAME-focus, if that is not what the control shows already.
!macro SkFollow HWND NAME SHOWN W H
  ${If} ${HWND} P<> 0
    StrCpy $R1 "${NAME}"
    ${If} $R3 P= ${HWND}
    ${AndIf} $R4 = 0
      StrCpy $R1 "$R1-focus"
    ${ElseIf} $R2 P= ${HWND}
    ${AndIf} ${HWND} P<> $SkCheck
      StrCpy $R1 "$R1-hover"
    ${EndIf}
    ${If} $R1 != ${SHOWN}
      StrCpy ${SHOWN} $R1
      !insertmacro SkShow ${HWND} ${BM_SETIMAGE} "$R1" ${W} ${H}
    ${EndIf}
  ${EndIf}
!macroend

!macro SkMoveItem HWND X Y W H
  !insertmacro SkRect ${X} ${Y} ${W} ${H}
  System::Call 'user32::SetWindowPos(p ${HWND}, p 0, i $SkX, i $SkY, i $SkW, i $SkH, i 0x14)'
!macroend

!macro SkOuterPicture X Y W H NAME
  !insertmacro SkRect ${X} ${Y} ${W} ${H}
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "", i ${DEFAULT_STYLES}|${SS_BITMAP}, i $SkX, i $SkY, i $SkW, i $SkH, p $HWNDPARENT, p 0, p 0, p 0) p .s'
  Pop $SkNew
  !insertmacro SkShow $SkNew ${STM_SETIMAGE} "${NAME}" ${W} ${H}
!macroend

!macro SkWidthOf ART OUT
  StrCpy ${OUT} 116
  ${If} ${ART} == "reinstall"
    StrCpy ${OUT} 124
  ${ElseIf} ${ART} == "open"
    StrCpy ${OUT} 142
  ${EndIf}
!macroend

; ---- What installing and removing share

!macro SkShared UN END
Function ${UN}SkInit
  InitPluginsDir
  !ifdef SK_TEST_DPI
    StrCpy $SkDpi ${SK_TEST_DPI}
  !else
    System::Call 'user32::GetDpiForWindow(p $HWNDPARENT) i .s'
    Pop $SkDpi
    ${If} $SkDpi == "error" ; Windows before 10
    ${OrIf} $SkDpi < 96
      StrCpy $SkDpi 96
    ${EndIf}
  !endif

  SetOutPath $PLUGINSDIR
  ${If} $SkDpi <= 96
    File "${SK_DIR}\art\100\*.bmp"
  ${ElseIf} $SkDpi <= 120
    File "${SK_DIR}\art\125\*.bmp"
  ${ElseIf} $SkDpi <= 144
    File "${SK_DIR}\art\150\*.bmp"
  ${ElseIf} $SkDpi <= 168
    File "${SK_DIR}\art\175\*.bmp"
  ${Else}
    File "${SK_DIR}\art\200\*.bmp"
  ${EndIf}
  File "${SK_DIR}\regular.ttf"
  File "${SK_DIR}\bold.ttf"
  SetOutPath $TEMP ; so the folder of the pictures can be removed again

  System::Call 'gdi32::AddFontResourceExW(w "$PLUGINSDIR\regular.ttf", i 0x10, p 0)'
  System::Call 'gdi32::AddFontResourceExW(w "$PLUGINSDIR\bold.ttf", i 0x10, p 0)'
  !insertmacro SkRect 29 14 12 0
  System::Call 'gdi32::CreateFontW(i -$SkX, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 1, i 0, i 0, i 5, i 0, w "Skema Setup Bold") p .s'
  Pop $SkTitleFont
  System::Call 'gdi32::CreateFontW(i -$SkY, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 1, i 0, i 0, i 5, i 0, w "Skema Setup") p .s'
  Pop $SkTextFont
  System::Call 'gdi32::CreateFontW(i -$SkW, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 1, i 0, i 0, i 5, i 0, w "Skema Setup") p .s'
  Pop $SkSmallFont

  ; Keep the window as it is when it is dragged to a screen with another scale.
  System::Call 'user32::SetDialogDpiChangeBehavior(p $HWNDPARENT, i 1, i 1)'
  ; Dark title bar (Windows 10 2004), in the colour of the window (Windows 11)
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i 0x1F1614, i 4)'

  ; Everything of the standard window goes away, except its buttons: they work the pages, unseen.
  !insertmacro SkHideItem 1028
  !insertmacro SkHideItem 1256
  !insertmacro SkHideItem 1034
  !insertmacro SkHideItem 1035
  !insertmacro SkHideItem 1036
  !insertmacro SkHideItem 1037
  !insertmacro SkHideItem 1038
  !insertmacro SkHideItem 1039
  !insertmacro SkHideItem 1045
  !insertmacro SkHideItem 1
  !insertmacro SkHideItem 2
  !insertmacro SkHideItem 3
  SetCtlColors $HWNDPARENT "" "${SK_APP}"

  GetDlgItem $SkNew $HWNDPARENT 1018
  !insertmacro SkMoveItem $SkNew 0 ${SK_PAGE_TOP} ${SK_PAGE_WIDTH} ${SK_PAGE_HEIGHT}
  !insertmacro SkOuterPicture 340 0 340 400 "map"
  !insertmacro SkOuterPicture 36 32 48 48 "logo"

  ; The size of the window with its title bar, in the middle of its screen
  Push $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  Push $R5
  Push $R6
  !insertmacro SkRect 0 0 ${SK_WIDTH} ${SK_HEIGHT}
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, @r0)'
  System::Call '*$0(i .R0, i .R1, i .R2, i .R3)'
  System::Call 'user32::GetClientRect(p $HWNDPARENT, @r0)'
  System::Call '*$0(i, i, i .R4, i .R5)'
  IntOp $SkW $SkW + $R2
  IntOp $SkW $SkW - $R0
  IntOp $SkW $SkW - $R4
  IntOp $SkH $SkH + $R3
  IntOp $SkH $SkH - $R1
  IntOp $SkH $SkH - $R5
  System::Call 'user32::MonitorFromWindow(p $HWNDPARENT, i 2) p .R6'
  System::Call '*(&l4, i, i, i, i, i, i, i, i, i) p .r0'
  System::Call 'user32::GetMonitorInfoW(p R6, p r0)'
  System::Call '*$0(i, i, i, i, i, i .R0, i .R1, i .R2, i .R3, i)'
  System::Free $0
  IntOp $SkX $R0 + $R2
  IntOp $SkX $SkX - $SkW
  IntOp $SkX $SkX / 2
  IntOp $SkY $R1 + $R3
  IntOp $SkY $SkY - $SkH
  IntOp $SkY $SkY / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i $SkX, i $SkY, i $SkW, i $SkH, i 0x14)'
  Pop $R6
  Pop $R5
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Pop $R0
FunctionEnd

Function ${END}
  System::Call 'gdi32::RemoveFontResourceExW(w "$PLUGINSDIR\regular.ttf", i 0x10, p 0)'
  System::Call 'gdi32::RemoveFontResourceExW(w "$PLUGINSDIR\bold.ttf", i 0x10, p 0)'
FunctionEnd

; Starts a page: an empty dialog in $SkPage
Function ${UN}SkBegin
  StrCpy $SkMain 0
  StrCpy $SkSide 0
  StrCpy $SkCheck 0
  StrCpy $SkMainShown ""
  StrCpy $SkSideShown ""
  StrCpy $SkCheckShown ""
  nsDialogs::Create 1018
  Pop $SkPage
  SetCtlColors $SkPage "" "${SK_APP}"
FunctionEnd

; The tick box in front of a text; $SkChecked is its first and last state.
Function ${UN}SkAddCheck
  !insertmacro SkButton 33 $SkCheckTop 24 24 ${BS_AUTOCHECKBOX}|${BS_PUSHLIKE} "$SkCheckShown"
  StrCpy $SkCheckShown ""
  StrCpy $SkCheck $SkNew
  SendMessage $SkCheck ${BM_SETCHECK} $SkChecked 0
FunctionEnd

Function ${UN}SkToggle ; the text beside the box was clicked
  Pop $SkNew
  SendMessage $SkCheck ${BM_CLICK} 0 0
FunctionEnd

Function ${UN}SkAddMain ; the white button
  !insertmacro SkWidthOf $SkMainArt $R0
  !insertmacro SkButton 32 234 $R0 46 0 "$SkMainShown"
  StrCpy $SkMainShown ""
  StrCpy $SkMain $SkNew
  GetFunctionAddress $R0 ${UN}SkNext
  nsDialogs::OnClick $SkMain $R0
FunctionEnd

Function ${UN}SkNext
  Pop $SkNew
  SendMessage $HWNDPARENT 0x408 1 0
FunctionEnd

Function ${UN}SkQuit
  Pop $SkNew
  SendMessage $HWNDPARENT ${WM_COMMAND} 2 0
FunctionEnd

Function ${UN}SkGo ; shows the page until it is left
  Call ${UN}SkTick
  GetFunctionAddress $R0 ${UN}SkTick
  nsDialogs::CreateTimer $R0 60
  ${If} $SkMain P<> 0
    System::Call 'user32::SetFocus(p $SkMain)'
  ${EndIf}
  nsDialogs::Show
  GetFunctionAddress $R0 ${UN}SkTick
  nsDialogs::KillTimer $R0
FunctionEnd

Function ${UN}SkTick
  Push $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  System::Call 'user32::GetCursorPos(@r0)'
  System::Call '*$0(i .R0, i .R1)'
  System::Call 'user32::WindowFromPoint(i R0, i R1) p .R2'
  System::Call 'user32::GetFocus() p .R3'
  ; The ring shows once the keyboard is used, as everywhere in Windows.
  SendMessage $SkPage 0x129 0 0 $R4
  IntOp $R4 $R4 & 1
  !insertmacro SkWidthOf $SkMainArt $R0
  !insertmacro SkFollow $SkMain $SkMainArt $SkMainShown $R0 46
  ${If} $SkSideArt == "change"
    !insertmacro SkFollow $SkSide $SkSideArt $SkSideShown 64 28
  ${Else}
    !insertmacro SkFollow $SkSide $SkSideArt $SkSideShown 100 46
  ${EndIf}
  ${If} $SkCheck P<> 0
    SendMessage $SkCheck ${BM_GETCHECK} 0 0 $SkChecked
    ${If} $SkChecked = 1
      !insertmacro SkFollow $SkCheck "check-on" $SkCheckShown 24 24
    ${Else}
      !insertmacro SkFollow $SkCheck "check-off" $SkCheckShown 24 24
    ${EndIf}
  ${EndIf}
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Pop $R0
FunctionEnd

; $R0 = 1 when the app is open. Tauri's script would offer to end it, unsaved work and all.
Function ${UN}SkAppIsOpen
  StrCpy $R0 0
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    !insertmacro RestartManager_StartSession $RestartManagerSession
    ${If} $RestartManagerSession != ""
      !insertmacro RestartManager_RegisterFile $RestartManagerSession "$INSTDIR\${MAINBINARYNAME}.exe"
      ${If} $0 = 0
        System::Call 'RSTRTMGR::RmGetList(p $RestartManagerSession, *i .r1, *i .r2, p 0, *i .r3) i .r0'
        ${If} $0 = ${ERROR_MORE_DATA}
          StrCpy $R0 1
        ${EndIf}
      ${EndIf}
      !insertmacro RestartManager_EndSession $RestartManagerSession
    ${EndIf}
  ${EndIf}
FunctionEnd

; The page Windows' setup engine fills while it works. Its own progress bar becomes the line.
Function ${UN}SkWorking
  FindWindow $SkPage "#32770" "" $HWNDPARENT
  SetCtlColors $SkPage "" "${SK_APP}"
  !insertmacro SkMoveItem $SkPage 0 ${SK_PAGE_TOP} ${SK_PAGE_WIDTH} 226 ; the button below stays free

  GetDlgItem $SkNew $SkPage 1016
  ShowWindow $SkNew ${SW_HIDE}
  GetDlgItem $SkNew $SkPage 1027
  ShowWindow $SkNew ${SW_HIDE}

  GetDlgItem $SkNew $SkPage 1006
  System::Call 'user32::SetWindowLong(p $SkNew, i -16, i ${DEFAULT_STYLES}|${SS_NOPREFIX}|0x2000)' ; long paths wrap
  !insertmacro SkMoveItem $SkNew 36 176 300 34
  SendMessage $SkNew ${WM_SETFONT} $SkSmallFont 1
  SetCtlColors $SkNew "${SK_MUTE}" "${SK_APP}"

  !insertmacro SkWorkText 36 0 300 38 $SkTitleFont "${SK_TEXT}" "$R8" 0
  !insertmacro SkWorkText 36 42 296 40 $SkTextFont "${SK_MUTE}" "$R9" 0
  !insertmacro SkWorkText 27 138 40 18 $SkSmallFont "${SK_MUTE}" "App" 1
  !insertmacro SkWorkText 162 138 40 18 $SkSmallFont "${SK_MUTE}" "Tools" 1
  !insertmacro SkWorkText 292 138 40 18 $SkSmallFont "${SK_MUTE}" "$R7" 1

  GetDlgItem $SkNew $SkPage 1004
  System::Call 'uxtheme::SetWindowTheme(p $SkNew, w " ", w " ")'
  System::Call 'user32::SetWindowLong(p $SkNew, i -20, i 0)'
  System::Call 'user32::SetWindowLong(p $SkNew, i -16, i 0x54000001)' ; visible child, smooth, clips
  !insertmacro SkMoveItem $SkNew 47 115 270 8
  SendMessage $SkNew 0x2001 0 0x483530 ; the line ahead
  SendMessage $SkNew 0x409 0 0xFFA25A ; the line behind
  !insertmacro SkWorkStation 36
  !insertmacro SkWorkStation 171
  !insertmacro SkWorkStation 306

  ; The Cancel button of Windows' setup engine: switched off until something goes wrong, then the way
  ; out. It has a picture for each state (as is, pointed at, pressed, off, default, focused), and none
  ; for off. The button is wider than its picture, so that its name for screen readers lies beside it,
  ; and only the picture is cut out.
  !insertmacro SkRect 32 326 100 46
  System::Call 'comctl32::ImageList_Create(i $SkW, i $SkH, i 0x18, i 6, i 0) p .s'
  Pop $SkSide
  !insertmacro SkState "close"
  !insertmacro SkState "close-hover"
  !insertmacro SkState "close"
  !insertmacro SkState "none"
  !insertmacro SkState "close"
  !insertmacro SkState "close-focus"
  GetDlgItem $SkNew $HWNDPARENT 2
  System::Call 'user32::SetWindowLong(p $SkNew, i -16, i ${DEFAULT_STYLES}|${WS_TABSTOP}|${WS_DISABLED})'
  System::Call '*(p $SkSide, i 0, i 0, i 0, i 0, i 0) p .s'
  Pop $SkImage
  SendMessage $SkNew 0x1602 0 $SkImage ; BCM_SETIMAGELIST
  System::Free $SkImage
  System::Call 'gdi32::CreateRectRgn(i 6, i 6, i $SkW, i $SkH) p .s'
  Pop $SkImage
  System::Call 'user32::SetWindowRgn(p $SkNew, p $SkImage, i 1)'
  IntOp $SkX $SkX - 3
  IntOp $SkY $SkY - 3
  IntOp $SkW $SkW * 3
  IntOp $SkH $SkH + 6
  System::Call 'user32::SetWindowPos(p $SkNew, p 0, i $SkX, i $SkY, i $SkW, i $SkH, i 0x50)'
FunctionEnd
!macroend

!macro SkHideItem ID
  GetDlgItem $SkNew $HWNDPARENT ${ID}
  System::Call 'user32::SetWindowPos(p $SkNew, p 0, i -4000, i -4000, i 0, i 0, i 0x95)'
!macroend

!macro SkWorkText X Y W H FONT COLOUR TEXT CENTRED
  !insertmacro SkRect ${X} ${Y} ${W} ${H}
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "${TEXT}", i ${DEFAULT_STYLES}|${SS_NOPREFIX}|${CENTRED}, i $SkX, i $SkY, i $SkW, i $SkH, p $SkPage, p 0, p 0, p 0) p .s'
  Pop $SkNew
  SendMessage $SkNew ${WM_SETFONT} ${FONT} 1
  SetCtlColors $SkNew "${COLOUR}" "${SK_APP}"
!macroend

!macro SkState NAME
  !insertmacro SkRect 32 326 100 46
  System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\${NAME}.bmp", i 0, i $SkW, i $SkH, i 0x10) p .s'
  Pop $SkImage
  System::Call 'comctl32::ImageList_Add(p $SkSide, p $SkImage, p 0)'
  System::Call 'gdi32::DeleteObject(p $SkImage)'
!macroend

!macro SkWorkStation X
  !insertmacro SkRect ${X} 108 22 22
  System::Call 'user32::CreateWindowExW(i 0, w "STATIC", w "", i ${DEFAULT_STYLES}|${SS_BITMAP}, i $SkX, i $SkY, i $SkW, i $SkH, p $SkPage, p 0, p 0, p 0) p .s'
  Pop $SkNew
  !insertmacro SkShow $SkNew ${STM_SETIMAGE} "station" 22 22
  System::Call 'user32::SetWindowPos(p $SkNew, p 0, i 0, i 0, i 0, i 0, i 0x13)' ; above the line
!macroend

!macro SkForget NAME
  !ifdef ${NAME}
    !undef ${NAME}
  !endif
!macroend

!macro SkForgetPage
  !insertmacro SkForget MUI_PAGE_CUSTOMFUNCTION_PRE
  !insertmacro SkForget MUI_PAGE_CUSTOMFUNCTION_SHOW
  !insertmacro SkForget MUI_PAGE_CUSTOMFUNCTION_LEAVE
!macroend

; ---- Installing

!macroundef MUI_PAGE_WELCOME
!macro MUI_PAGE_WELCOME
  !insertmacro MUI_PAGE_INIT
  !insertmacro SkForgetPage
  !insertmacro SkShared "" .onGUIEnd
  Page custom SkStart SkStartLeave

Function SkStart
  ${If} $PassiveMode = 1
    Abort
  ${EndIf}

  ; The same question as Tauri's page: is it here already, and which version?
  StrCpy $SkMode "install"
  ReadRegStr $SkOldVersion SHCTX "${UNINSTKEY}" "DisplayVersion"
  ${If} $SkOldVersion != ""
    nsis_tauri_utils::SemverCompare "${VERSION}" $SkOldVersion
    Pop $R0
    ${If} $R0 = 0
      StrCpy $SkMode "reinstall"
    ${ElseIf} $R0 = 1
      StrCpy $SkMode "update"
    ${Else}
      StrCpy $SkMode "older"
    ${EndIf}
  ${EndIf}

  ${Switch} $SkMode
    ${Case} "update"
      StrCpy $R8 "Update ${PRODUCTNAME}"
      StrCpy $R9 "From version $SkOldVersion to ${VERSION}.$\nYour projects and settings stay."
      StrCpy $SkMainArt "update"
      StrCpy $SkMainShown "Update"
      ${Break}
    ${Case} "reinstall"
      StrCpy $R8 "Reinstall ${PRODUCTNAME}"
      StrCpy $R9 "Version ${VERSION} is here already. This puts a fresh copy in its place. Your projects and settings stay."
      StrCpy $SkMainArt "reinstall"
      StrCpy $SkMainShown "Reinstall"
      ${Break}
    ${Case} "older"
      StrCpy $R8 "Install ${VERSION}"
      StrCpy $R9 "You have the newer version $SkOldVersion. This puts back version ${VERSION}, which may not open newer projects."
      StrCpy $SkMainArt "install"
      StrCpy $SkMainShown "Install"
      ${Break}
    ${Default}
      StrCpy $R8 "Install ${PRODUCTNAME}"
      StrCpy $R9 "Build a whole IoT system in 3D$\nbefore you buy any hardware."
      StrCpy $SkMainArt "install"
      StrCpy $SkMainShown "Install"
  ${EndSwitch}

  StrCpy $SkMainText $SkMainShown
  StrCpy $R7 $SkMainShown
  Call SkBegin
  StrCpy $SkMainShown $R7
  !insertmacro SkText 36 0 300 38 $SkTitleFont "${SK_TEXT}" "$R8"
  !insertmacro SkText 36 42 296 60 $SkTextFont "${SK_MUTE}" "$R9"

  ${If} $SkMode == "install"
    !insertmacro SkText 36 98 200 17 $SkSmallFont "${SK_MUTE}" "Folder"
    !insertmacro SkRect 47 126 214 18
    nsDialogs::CreateControl EDIT ${DEFAULT_STYLES}|${WS_TABSTOP}|${ES_AUTOHSCROLL} 0 $SkX $SkY $SkW $SkH "$INSTDIR"
    Pop $SkFolder
    SendMessage $SkFolder ${WM_SETFONT} $SkSmallFont 1
    SetCtlColors $SkFolder "${SK_TEXT}" "${SK_PANEL}"
    !insertmacro SkButton 266 121 64 28 0 "Change the folder"
    StrCpy $SkSide $SkNew
    StrCpy $SkSideArt "change"
    GetFunctionAddress $R0 SkChooseFolder
    nsDialogs::OnClick $SkSide $R0

    ${If} $SkChecked == ""
      StrCpy $SkChecked 1
    ${EndIf}
    StrCpy $SkCheckShown "Put ${PRODUCTNAME} on the desktop"
    StrCpy $SkCheckTop 162
    Call SkAddCheck
    !insertmacro SkText 64 165 260 20 $SkTextFont "${SK_TEXT}" "Put ${PRODUCTNAME} on the desktop"
    GetFunctionAddress $R0 SkToggle
    nsDialogs::OnClick $SkNew $R0
  ${EndIf}
  !insertmacro SkText 36 192 300 34 $SkSmallFont "${SK_ERROR}" ""
  StrCpy $SkError $SkNew

  Call SkAddMain
  ${If} $SkMode == "install"
    !insertmacro SkPicture 36 118 300 34 "field" ; last, so it lies behind the folder
  ${EndIf}
  Call SkGo
FunctionEnd

Function SkChooseFolder
  Pop $SkNew
  ${NSD_GetText} $SkFolder $R0
  nsDialogs::SelectFolderDialog "Where should ${PRODUCTNAME} go?" $R0
  Pop $R0
  ${If} $R0 != error
    ; A folder of its own, unless that is what was picked
    ${GetFileName} $R0 $R1
    ${If} $R1 != "${PRODUCTNAME}"
      StrCpy $R1 $R0 1 -1
      ${If} $R1 == "\"
        StrCpy $R0 $R0 -1
      ${EndIf}
      StrCpy $R0 "$R0\${PRODUCTNAME}"
    ${EndIf}
    ${NSD_SetText} $SkFolder $R0
    ${NSD_SetText} $SkError ""
  ${EndIf}
FunctionEnd

Function SkStartLeave
  ${If} $SkMode == "install"
    ${NSD_GetText} $SkFolder $R0
    ; C:\ something, long enough not to be a bare drive
    StrCpy $R1 $R0 2 1
    StrLen $R2 $R0
    ${If} $R1 != ":\"
    ${OrIf} $R2 < 4
      ${NSD_SetText} $SkError "Choose a folder on this computer, such as C:\Apps\${PRODUCTNAME}."
      Abort
    ${EndIf}

    StrCpy $R1 $R0 3
    ClearErrors
    ${DriveSpace} $R1 "/D=F /S=M" $R2
    ${If} ${Errors}
      ${NSD_SetText} $SkError "There is no drive $R1 on this computer."
      Abort
    ${EndIf}
    IntOp $R3 ${ESTIMATEDSIZE} / 1024
    ${If} $R2 < $R3
      ${NSD_SetText} $SkError "${PRODUCTNAME} needs $R3 MB, and drive $R1 has less. Free some space or choose another drive."
      Abort
    ${EndIf}

    ; Find out now, not halfway, whether files can be written there.
    ClearErrors
    CreateDirectory $R0
    ${If} ${Errors}
      StrCpy $R1 ""
    ${Else}
      GetTempFileName $R1 $R0
    ${EndIf}
    ${If} $R1 == ""
      ${NSD_SetText} $SkError "Windows does not allow ${PRODUCTNAME} to use this folder. Choose another one."
      Abort
    ${EndIf}
    Delete $R1
    RMDir $R0 ; only if it is empty

    StrCpy $INSTDIR $R0
    SendMessage $SkCheck ${BM_GETCHECK} 0 0 $SkChecked
  ${Else}
    ; An update leaves the desktop as it is.
    StrCpy $SkChecked 0
    ${If} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
      StrCpy $SkChecked 1
    ${EndIf}
  ${EndIf}

  Call SkAppIsOpen
  ${If} $R0 = 1
    ${NSD_SetText} $SkError "${PRODUCTNAME} is open. Save your work and close it, then press $SkMainText again."
    Abort
  ${EndIf}

  ; Tauri's page asks whether to remove the old version first. This page has settled that: files are
  ; replaced where they are. In these two modes it goes on without asking (see SkResume).
  StrCpy $SkSavedPassive $PassiveMode
  StrCpy $SkSavedUpdate $UpdateMode
  StrCpy $PassiveMode 1
  StrCpy $UpdateMode 1
FunctionEnd
!macroend

; Stands where the folder page was, right after Tauri's own page.
!macroundef MUI_PAGE_DIRECTORY
!macro MUI_PAGE_DIRECTORY
  !insertmacro SkForgetPage
  Page custom SkResume

Function SkResume
  ${If} $SkMode != "" ; the first page was shown
    StrCpy $PassiveMode $SkSavedPassive
    StrCpy $UpdateMode $SkSavedUpdate
  ${EndIf}
  Abort
FunctionEnd
!macroend

!macroundef MUI_PAGE_INSTFILES
!macro MUI_PAGE_INSTFILES
  !insertmacro SkForgetPage
  Page instfiles "" SkInstalling

Function SkInstalling
  StrCpy $R8 "Installing ${PRODUCTNAME}"
  ${If} $SkMode == "update"
  ${OrIf} $UpdateMode = 1
    StrCpy $R8 "Updating ${PRODUCTNAME}"
  ${EndIf}
  StrCpy $R9 "Copying the app and the Arduino tools."
  StrCpy $R7 "Ready"
  Call SkWorking
FunctionEnd
!macroend

!macroundef MUI_PAGE_FINISH
!macro MUI_PAGE_FINISH
  !insertmacro SkForgetPage
  Page custom SkDone SkDoneLeave

Function SkDone
  ${If} $PassiveMode = 1
    Abort
  ${EndIf}
  Call SkBegin
  StrCpy $SkOpen 1
  !insertmacro SkText 36 0 300 38 $SkTitleFont "${SK_TEXT}" "${PRODUCTNAME} is ready"
  !insertmacro SkText 36 42 296 40 $SkTextFont "${SK_MUTE}" "Version ${VERSION} is installed."
  !insertmacro SkPicture 36 108 292 22 "done"
  StrCpy $SkMainArt "open"
  StrCpy $SkMainShown "Open ${PRODUCTNAME}"
  Call SkAddMain
  !insertmacro SkButton 182 234 100 46 0 "Close"
  StrCpy $SkSide $SkNew
  StrCpy $SkSideArt "close"
  GetFunctionAddress $R0 SkCloseOnly
  nsDialogs::OnClick $SkSide $R0
  Call SkGo
FunctionEnd

Function SkCloseOnly
  StrCpy $SkOpen 0
  Call SkNext
FunctionEnd

Function SkDoneLeave
  ${If} $SkOpen = 1
    Call RunMainBinary
  ${EndIf}
FunctionEnd
!macroend

; ---- Removing

!macroundef MUI_UNPAGE_CONFIRM
!macro MUI_UNPAGE_CONFIRM
  !insertmacro MUI_UNPAGE_INIT
  !insertmacro SkForgetPage
  !insertmacro SkShared "un." un.onGUIEnd
  UninstPage custom un.SkAsk un.SkAskLeave

Function un.SkAsk
  ${If} $PassiveMode = 1
    Abort
  ${EndIf}
  Call un.SkBegin
  !insertmacro SkText 36 0 300 38 $SkTitleFont "${SK_TEXT}" "Remove ${PRODUCTNAME}"
  !insertmacro SkText 36 42 296 60 $SkTextFont "${SK_MUTE}" "This takes ${PRODUCTNAME} off this computer.$\nProjects you saved stay where they are."

  StrCpy $SkChecked 0
  ${If} $DeleteAppDataCheckboxState = 1 ; asked for with /DELETEAPPDATA
    StrCpy $SkChecked 1
  ${EndIf}
  StrCpy $SkCheckShown "Also delete settings, recovery copies and downloaded compilers"
  StrCpy $SkCheckTop 122
  Call un.SkAddCheck
  !insertmacro SkText 64 125 262 40 $SkTextFont "${SK_TEXT}" "Also delete settings, recovery copies and downloaded compilers"
  GetFunctionAddress $R0 un.SkToggle
  nsDialogs::OnClick $SkNew $R0

  !insertmacro SkText 36 192 300 34 $SkSmallFont "${SK_ERROR}" ""
  StrCpy $SkError $SkNew

  StrCpy $SkMainArt "remove"
  StrCpy $SkMainShown "Remove"
  Call un.SkAddMain
  !insertmacro SkButton 156 234 100 46 0 "Cancel"
  StrCpy $SkSide $SkNew
  StrCpy $SkSideArt "cancel"
  GetFunctionAddress $R0 un.SkQuit
  nsDialogs::OnClick $SkSide $R0
  Call un.SkGo
FunctionEnd

Function un.SkAskLeave
  Call un.SkAppIsOpen
  ${If} $R0 = 1
    ${NSD_SetText} $SkError "${PRODUCTNAME} is open. Save your work and close it, then press Remove again."
    Abort
  ${EndIf}
  SendMessage $SkCheck ${BM_GETCHECK} 0 0 $DeleteAppDataCheckboxState
FunctionEnd
!macroend

!macroundef MUI_UNPAGE_INSTFILES
!macro MUI_UNPAGE_INSTFILES
  !insertmacro SkForgetPage
  UninstPage instfiles "" un.SkRemoving
  UninstPage custom un.SkGone

Function un.SkRemoving
  StrCpy $R8 "Removing ${PRODUCTNAME}"
  StrCpy $R9 "Taking away the app and its tools."
  StrCpy $R7 "Done"
  Call un.SkWorking
FunctionEnd

Function un.SkGone
  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    Abort
  ${EndIf}
  Call un.SkBegin
  !insertmacro SkText 36 0 300 38 $SkTitleFont "${SK_TEXT}" "${PRODUCTNAME} is removed"
  !insertmacro SkText 36 42 296 40 $SkTextFont "${SK_MUTE}" "Your projects are where you saved them."
  !insertmacro SkPicture 36 108 292 22 "done"
  !insertmacro SkButton 32 234 100 46 0 "Close"
  StrCpy $SkSide $SkNew
  StrCpy $SkSideArt "close"
  GetFunctionAddress $R0 un.SkNext
  nsDialogs::OnClick $SkSide $R0
  Call un.SkGo
FunctionEnd
!macroend
