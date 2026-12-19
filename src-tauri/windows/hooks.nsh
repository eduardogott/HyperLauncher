; Extra steps for the Windows installer (Tauri NSIS hooks).

; Uninstalling also removes "HyperLauncher" from Explorer's Send to menu, which the app adds.
!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$APPDATA\Microsoft\Windows\SendTo\HyperLauncher.lnk"
!macroend
