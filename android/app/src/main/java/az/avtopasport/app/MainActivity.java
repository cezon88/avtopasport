package az.avtopasport.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(Elm327Plugin.class);
        super.onCreate(savedInstanceState);
    }
}
