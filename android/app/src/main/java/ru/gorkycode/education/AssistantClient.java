package ru.gorkycode.education;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public final class AssistantClient {
    public interface Callback {
        void onReply(String title, String text);

        void onError();
    }

    private AssistantClient() {}

    public static void ask(String prompt, String context, Callback callback) {
        new Thread(() -> {
            HttpURLConnection connection = null;
            try {
                JSONObject body = new JSONObject();
                body.put("prompt", prompt);
                if (context != null && !context.isEmpty()) body.put("context", context);
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                connection = (HttpURLConnection) new URL(BuildConfig.API_BASE + "/assistant").openConnection();
                connection.setConnectTimeout(4000);
                connection.setReadTimeout(30000);
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setDoOutput(true);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(bytes);
                }
                if (connection.getResponseCode() != 200) {
                    callback.onError();
                    return;
                }
                StringBuilder raw = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) raw.append(line);
                }
                JSONObject json = new JSONObject(raw.toString());
                JSONArray items = json.getJSONArray("items");
                StringBuilder text = new StringBuilder();
                for (int i = 0; i < items.length(); i++) {
                    if (i > 0) text.append('\n');
                    text.append(i + 1).append(". ").append(items.getString(i));
                }
                callback.onReply(json.getString("title"), text.toString());
            } catch (Exception error) {
                callback.onError();
            } finally {
                if (connection != null) connection.disconnect();
            }
        }).start();
    }
}
