package az.avtopasport.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "Elm327",
    permissions = {
        @Permission(
            alias = "bluetooth",
            strings = {
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN
            }
        )
    }
)
public class Elm327Plugin extends Plugin {
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private boolean hasBluetoothPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        return getPermissionState("bluetooth") == PermissionState.GRANTED;
    }

    @PluginMethod
    public void listPairedDevices(PluginCall call) {
        if (!hasBluetoothPermission()) {
            requestPermissionForAlias("bluetooth", call, "bluetoothPermsCallback");
            return;
        }
        returnPairedDevices(call);
    }

    @PermissionCallback
    private void bluetoothPermsCallback(PluginCall call) {
        if (!hasBluetoothPermission()) {
            call.reject("Bluetooth icazəsi verilmədi.");
            return;
        }
        if ("readTroubleCodes".equals(call.getMethodName())) {
            readTroubleCodes(call);
        } else {
            returnPairedDevices(call);
        }
    }

    @SuppressLint("MissingPermission")
    private void returnPairedDevices(PluginCall call) {
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null) {
            call.reject("Bu cihazda Bluetooth dəstəyi yoxdur.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Bluetooth-u yandırın və ELM327 cihazını qoşun.");
            return;
        }

        JSArray list = new JSArray();
        Set<BluetoothDevice> bonded = adapter.getBondedDevices();
        if (bonded != null) {
            for (BluetoothDevice dev : bonded) {
                JSObject item = new JSObject();
                item.put("name", dev.getName() != null ? dev.getName() : "Naməlum cihaz");
                item.put("address", dev.getAddress());
                list.put(item);
            }
        }
        JSObject res = new JSObject();
        res.put("devices", list);
        call.resolve(res);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void readTroubleCodes(PluginCall call) {
        if (!hasBluetoothPermission()) {
            requestPermissionForAlias("bluetooth", call, "bluetoothPermsCallback");
            return;
        }

        String address = call.getString("address");
        if (address == null || address.trim().isEmpty()) {
            call.reject("ELM327 cihaz ünvanı seçilməyib.");
            return;
        }

        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Bluetooth aktiv deyil.");
            return;
        }

        executor.execute(() -> {
            BluetoothSocket socket = null;
            try {
                BluetoothDevice device = adapter.getRemoteDevice(address.trim());
                try {
                    adapter.cancelDiscovery();
                } catch (Exception ignored) {
                }

                socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
                socket.connect();

                OutputStream out = socket.getOutputStream();
                InputStream in = socket.getInputStream();

                sendCommand(out, in, "ATZ", 1800);
                sendCommand(out, in, "ATE0", 1000);
                sendCommand(out, in, "ATSP0", 1200);
                String rawDtc = sendCommand(out, in, "03", 3500);

                List<String> codes = parseMode03(rawDtc);
                JSArray arr = new JSArray();
                for (String c : codes) {
                    arr.put(c);
                }

                JSObject res = new JSObject();
                res.put("codes", arr);
                res.put("raw", rawDtc);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("ELM327 qoşulma xətası: " + e.getMessage());
            } finally {
                if (socket != null) {
                    try {
                        socket.close();
                    } catch (IOException ignored) {
                    }
                }
            }
        });
    }

    private String sendCommand(OutputStream out, InputStream in, String cmd, long timeoutMs) throws IOException, InterruptedException {
        while (in.available() > 0) {
            in.read();
        }
        out.write((cmd + "\r").getBytes(StandardCharsets.US_ASCII));
        out.flush();

        StringBuilder sb = new StringBuilder();
        long deadline = System.currentTimeMillis() + timeoutMs;
        byte[] buf = new byte[256];
        while (System.currentTimeMillis() < deadline) {
            if (in.available() > 0) {
                int len = in.read(buf);
                if (len > 0) {
                    String chunk = new String(buf, 0, len, StandardCharsets.US_ASCII);
                    sb.append(chunk);
                    if (sb.indexOf(">") >= 0) {
                        break;
                    }
                }
            } else {
                Thread.sleep(40);
            }
        }
        return sb.toString();
    }

    private List<String> parseMode03(String rawText) {
        LinkedHashSet<String> found = new LinkedHashSet<>();
        if (rawText == null) return new ArrayList<>();

        String[] lines = rawText.toUpperCase().split("[\\r\\n]+");
        for (String line : lines) {
            String cleaned = line.replaceAll("[^0-9A-F\\s]", " ").trim();
            if (cleaned.isEmpty()) continue;

            String[] rawTokens = cleaned.split("\\s+");
            List<String> hexBytes = new ArrayList<>();
            for (String t : rawTokens) {
                if (t.matches("[0-9A-F]{2}")) {
                    hexBytes.add(t);
                }
            }

            int idx43 = hexBytes.indexOf("43");
            if (idx43 < 0) continue;

            List<String> after = hexBytes.subList(idx43 + 1, hexBytes.size());
            int start = (after.size() % 2 == 1) ? 1 : 0; // CAN formatda say baytını ötür
            for (int i = start; i + 1 < after.size(); i += 2) {
                String pair = after.get(i) + after.get(i + 1);
                if ("0000".equals(pair)) continue;
                String prefix = mapDtcPrefix(pair.charAt(0));
                if (prefix != null) {
                    found.add(prefix + pair.substring(1));
                }
            }
        }
        return new ArrayList<>(found);
    }

    private String mapDtcPrefix(char nibble) {
        switch (nibble) {
            case '0': return "P0";
            case '1': return "P1";
            case '2': return "P2";
            case '3': return "P3";
            case '4': return "C0";
            case '5': return "C1";
            case '6': return "C2";
            case '7': return "C3";
            case '8': return "B0";
            case '9': return "B1";
            case 'A': return "B2";
            case 'B': return "B3";
            case 'C': return "U0";
            case 'D': return "U1";
            case 'E': return "U2";
            case 'F': return "U3";
            default: return null;
        }
    }
}
