package com.fixring.ffsensipro

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.fixring.ffsensipro.ui.FFSensiProApp
import com.fixring.ffsensipro.ui.theme.FFSensiTheme

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        val container = appContainer
        container.shizukuManager.start()

        setContent {
            FFSensiTheme {
                FFSensiProApp(container = container)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        // Re-probe on every resume: the user may have just started or stopped Shizuku.
        appContainer.shizukuManager.refresh()
    }
}
