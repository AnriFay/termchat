; termchat — instalátor pro Windows (NSIS, instalace jen pro aktuálního uživatele, bez admin práv)
; Sestavení: viz scripts/build-installer.sh

Unicode true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\dist\win-unpacked"
!endif
!ifndef OUTFILE
  !define OUTFILE "..\dist\termchat-Setup-${VERSION}.exe"
!endif

!define APPNAME "termchat"
!define APPID "cz.anrifay.termchat"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}"

Name "${APPNAME} ${VERSION}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
InstallDirRegKey HKCU "Software\${APPNAME}" "InstallDir"
BrandingText "${APPNAME} ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "CompanyName" "AnriFay"
VIAddVersionKey "FileDescription" "${APPNAME} installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "(c) 2026 AnriFay, MIT"

!include "MUI2.nsh"
!include "FileFunc.nsh"

!define MUI_ICON "..\assets\icon.ico"
!define MUI_UNICON "..\assets\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\termchat.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Spustit termchat"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Czech"
!insertmacro MUI_LANGUAGE "English"

Section "termchat" SecMain
  ; běžící instanci zavřít, jinak nejdou přepsat soubory
  nsExec::Exec 'taskkill /F /IM termchat.exe'
  Sleep 500

  SetOutPath "$INSTDIR"
  File /r "${SRCDIR}\*.*"

  WriteUninstaller "$INSTDIR\Uninstall termchat.exe"

  CreateShortCut "$SMPROGRAMS\termchat.lnk" "$INSTDIR\termchat.exe" "" "$INSTDIR\termchat.exe" 0
  CreateShortCut "$DESKTOP\termchat.lnk" "$INSTDIR\termchat.exe" "" "$INSTDIR\termchat.exe" 0

  WriteRegStr HKCU "Software\${APPNAME}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "AnriFay"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\termchat.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "URLInfoAbout" "https://github.com/AnriFay/termchat"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall termchat.exe"'
  WriteRegStr HKCU "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall termchat.exe" /S'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM termchat.exe'
  Sleep 500
  Delete "$SMPROGRAMS\termchat.lnk"
  Delete "$DESKTOP\termchat.lnk"
  ; spuštění s Windows (zapisuje aplikace)
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "cz.anrifay.termchat"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.termchat"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\${APPNAME}"
  ; přihlášení a nastavení v %APPDATA%\termchat zůstávají (pro případnou reinstalaci)
SectionEnd
