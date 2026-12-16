; The Windows setup (sonare-vX.Y.Z-setup.exe). make-setup.sh builds it (from ../../buildFE.sh,
; package_windows, and again in the release workflow around the signed .exe) with
;   makensis -DVERSION=1.7.0 -DAPP_EXE=<the built .exe> -DICON=<sonare.ico> -DOUTFILE=<setup.exe> windows-setup.nsi
;
; It installs for the current user only, into %LOCALAPPDATA%\Programs\Sonare, so it never asks
; for admin rights. The app keeps its data in the user's data folder (dataLocation "system"), not
; here, so updating or uninstalling leaves the library, settings and downloads alone.
;
; Updates: the app downloads the newer setup, opens it and quits (storage/appUpdate.ts). A setup
; that finds Sonare already installed skips straight to installing over it, waits for the app to
; close, and opens it again at the end.
;
; Error reports: a page after the welcome page has a "Send error reports" box, ticked. Unticking
; it writes setup.ini beside Sonare.exe, which the app reads on its next start and applies to
; Settings → About → Send error reports (src/lib/setupOptions.ts). A silent install (/S, as
; winget runs it) keeps the app's default, on, unless it is given /ERRORREPORTS=0 (or =1).
; Updates skip the page and leave the setting alone.

Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "nsDialogs.nsh"

!define NAME "Sonare"
!define PUBLISHER "Rajan Kumar"
!define EXE "Sonare.exe"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sonare"

Name "${NAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Sonare"
BrandingText "Sonare ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "Sonare Setup"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 ${PUBLISHER}"

Var Updating
; "0" or "1" to write into setup.ini for the app; "" leaves the app's setting as it is.
Var ErrorReports
Var ReportsBox

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Open Sonare"
!define MUI_WELCOMEPAGE_TEXT "This installs Sonare ${VERSION} for your Windows account. It doesn't need administrator rights.$\r$\n$\r$\nSonare's privacy policy: https://sonare.vip/privacy$\r$\n$\r$\nClick Next to continue."

!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipWhenUpdating
!insertmacro MUI_PAGE_WELCOME
Page custom ErrorReportsPage ErrorReportsLeave
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipWhenUpdating
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

; Waits up to 10 s for this user's Sonare to quit (the app closes itself when it opens an
; update), then offers to close it: a running Sonare.exe can't be replaced. A silent install
; (/S, as winget runs it) can't ask, so it closes Sonare and goes on (/SD IDOK).
!macro CLOSE_SONARE un
Function ${un}CloseSonare
  StrCpy $R1 0
  ReadEnvStr $R3 USERNAME
  check:
    nsExec::ExecToStack '"$SYSDIR\cmd.exe" /c ""$SYSDIR\tasklist.exe" /NH /FI "IMAGENAME eq ${EXE}" /FI "USERNAME eq $R3" | "$SYSDIR\find.exe" /I "${EXE}""'
    Pop $R0
    Pop $R2
    ${If} $R0 != 0
      Return
    ${EndIf}
    ${If} $R1 == 0
      DetailPrint "Waiting for Sonare to close..."
    ${EndIf}
    IntOp $R1 $R1 + 1
    ${If} $R1 < 20
      Sleep 500
      Goto check
    ${EndIf}
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "Sonare is still running.$\r$\n$\r$\nClick OK to close it and continue, or Cancel to stop." /SD IDOK IDOK close
    Quit
  close:
    DetailPrint "Closing Sonare..."
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM ${EXE} /FI "USERNAME eq $R3"'
    Pop $R0
    Sleep 1000
FunctionEnd
!macroend
!insertmacro CLOSE_SONARE ""
!insertmacro CLOSE_SONARE "un."

; Sonare draws its window with Microsoft Edge WebView2. Windows 11 has it; an older Windows 10
; may not, and then Sonare can't open. Offer its download page (winget installs it itself, as
; the manifest's dependency, and a silent install doesn't ask). The registry keys are Microsoft's:
; https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution#detect-if-a-webview2-runtime-is-already-installed
!define WEBVIEW2_KEY "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
Function CheckWebView2
  ; This setup is 32-bit, so HKLM\SOFTWARE reads the WOW6432Node key the runtime writes.
  ReadRegStr $R0 HKLM "SOFTWARE\${WEBVIEW2_KEY}" "pv"
  ${If} $R0 == ""
  ${OrIf} $R0 == "0.0.0.0"
    ReadRegStr $R0 HKCU "Software\${WEBVIEW2_KEY}" "pv"
  ${EndIf}
  ${If} $R0 != ""
  ${AndIf} $R0 != "0.0.0.0"
    Return
  ${EndIf}
  DetailPrint "Microsoft Edge WebView2 Runtime is missing."
  MessageBox MB_YESNO|MB_ICONINFORMATION "Sonare needs the Microsoft Edge WebView2 Runtime, which this PC doesn't have yet.$\r$\n$\r$\nClick Yes to open its download page. Install the Evergreen runtime, then open Sonare." /SD IDNO IDNO done
  ExecShell "open" "https://developer.microsoft.com/microsoft-edge/webview2/"
  done:
FunctionEnd

Function .onInit
  StrCpy $Updating 0
  StrCpy $ErrorReports ""
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/ERRORREPORTS=" $R1
  ${IfNot} ${Errors}
    ${If} $R1 == 0
    ${OrIf} $R1 == 1
      StrCpy $ErrorReports $R1
    ${EndIf}
  ${EndIf}
  ReadRegStr $R0 HKCU "${UNINST_KEY}" "InstallLocation"
  ${If} $R0 != ""
  ${AndIf} ${FileExists} "$R0\${EXE}"
    StrCpy $INSTDIR $R0
    StrCpy $Updating 1
  ${EndIf}
FunctionEnd

; An update goes straight to installing, into the folder Sonare is already in.
Function SkipWhenUpdating
  ${If} $Updating == 1
    Abort
  ${EndIf}
FunctionEnd

; The "Send error reports" page. The privacy policy has the details (its "Logs and crash
; reports" section); keep this text in step with it.
Function ErrorReportsPage
  ${If} $Updating == 1
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Error reports" "Choose whether Sonare reports problems it runs into."
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 52u "When something breaks, Sonare sends an error report to its server: the error, technical details and the app version, so the problem can be fixed. Reports are deleted 90 days after the error last happened.$\r$\n$\r$\nYou can change this later in Sonare, under Settings > About."
  Pop $0
  ${NSD_CreateCheckbox} 0 60u 100% 12u "&Send error reports"
  Pop $ReportsBox
  ${If} $ErrorReports != 0
    ${NSD_Check} $ReportsBox
  ${EndIf}
  ${NSD_CreateLink} 0 82u 100% 12u "Sonare's privacy policy"
  Pop $0
  ${NSD_OnClick} $0 OpenPrivacyPolicy
  nsDialogs::Show
FunctionEnd

Function OpenPrivacyPolicy
  Pop $0
  ExecShell "open" "https://sonare.vip/privacy"
FunctionEnd

; Unticked: reports off. Ticked: the app's own setting stands (on in a new install), unless
; /ERRORREPORTS=1 asked to turn it on.
Function ErrorReportsLeave
  ${NSD_GetState} $ReportsBox $0
  ${If} $0 == ${BST_UNCHECKED}
    StrCpy $ErrorReports 0
  ${ElseIf} $ErrorReports != 1
    StrCpy $ErrorReports ""
  ${EndIf}
FunctionEnd

Section
  Call CloseSonare
  SetOutPath "$INSTDIR"
  File "/oname=${EXE}" "${APP_EXE}"
  File "/oname=sonare.ico" "${ICON}"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; For the app's next start (src/lib/setupOptions.ts). Written tells this install's choice from
  ; one the app already applied, so it applies once and a later change in Settings sticks.
  ${If} $ErrorReports != ""
    ${GetTime} "" "L" $0 $1 $2 $3 $4 $5 $6
    WriteINIStr "$INSTDIR\setup.ini" "Sonare" "ErrorReports" "$ErrorReports"
    WriteINIStr "$INSTDIR\setup.ini" "Sonare" "Written" "$2-$1-$0 $4:$5:$6"
  ${EndIf}

  CreateShortcut "$SMPROGRAMS\Sonare.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\sonare.ico"
  ; The desktop shortcut comes with the first install; an update leaves a deleted one deleted.
  ${If} $Updating == 0
  ${OrIf} ${FileExists} "$DESKTOP\Sonare.lnk"
    CreateShortcut "$DESKTOP\Sonare.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\sonare.ico"
  ${EndIf}

  ; Settings → Apps lists it, with its version and an Uninstall button.
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "URLInfoAbout" "https://sonare.vip"
  WriteRegStr HKCU "${UNINST_KEY}" "HelpLink" "https://github.com/Rajan694/sonare/issues"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\sonare.ico"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"

  Call CheckWebView2
SectionEnd

; Removes the app, its shortcuts and its Settings → Apps entry. The library, settings and
; downloads stay in the user's data folder.
Section "Uninstall"
  Call un.CloseSonare
  Delete "$INSTDIR\${EXE}"
  Delete "$INSTDIR\sonare.ico"
  Delete "$INSTDIR\uninstall.exe"
  Delete "$INSTDIR\setup.ini"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Sonare.lnk"
  Delete "$DESKTOP\Sonare.lnk"
  DeleteRegKey HKCU "${UNINST_KEY}"
SectionEnd
