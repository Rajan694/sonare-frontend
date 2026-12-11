package com.sonare.app

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.sonare.app.buildinfo.SonareBuildPackage
import com.sonare.app.updates.SonareUpdatesPackage
import com.sonare.app.downloads.SonareDownloadsPackage
import com.sonare.app.haptics.SonareHapticsPackage
import com.sonare.app.library.SonareLibraryPackage
import com.sonare.app.player.SonarePlayerPackage

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
          add(SonarePlayerPackage())
          add(SonareDownloadsPackage())
          add(SonareHapticsPackage())
          add(SonareLibraryPackage())
          add(SonareBuildPackage())
          add(SonareUpdatesPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // XML font families, so fontWeight 500 / 600 pick the real Medium / SemiBold files.
    ReactFontManager.getInstance().addCustomFont(this, "Geist", R.font.geist)
    ReactFontManager.getInstance().addCustomFont(this, "JetBrains Mono", R.font.jetbrains_mono)
    ReactFontManager.getInstance().addCustomFont(this, "Fraunces", R.font.fraunces)
    ReactFontManager.getInstance().addCustomFont(this, "Space Grotesk", R.font.space_grotesk)
    loadReactNative(this)
  }
}
