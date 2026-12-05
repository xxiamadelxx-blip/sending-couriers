package ru.courier.finance;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

final class LiveOrderCards {
    static final int LIMIT = 500;
    private final Map<String,JSONObject> cards = new LinkedHashMap<>();

    static Map<String,String> readFields(YandexScreenParser.Candidate candidate) {
        Map<String,String> fields = new LinkedHashMap<>();
        if (candidate != null) for (YandexScreenParser.Field field : candidate.fields) {
            fields.put(field.name, field.value);
        }
        return fields;
    }

    private static JSONObject toCard(YandexScreenParser.Candidate candidate) throws JSONException {
        Map<String,String> fields = readFields(candidate);
        JSONObject card = new JSONObject();
        card.put("orderNumber", fields.get("order_number"));
        card.put("startedAt", fields.get("started_at"));
        card.put("completedAt", fields.get("completed_at"));
        card.put("status", fields.get("status"));
        putMoney(card,fields,"totalKopecks","total_kopecks");
        putMoney(card,fields,"tipsKopecks","tips_kopecks");
        putMoney(card,fields,"bonusKopecks","bonus_kopecks");
        return card;
    }

    private static void putMoney(JSONObject card, Map<String,String> values, String field, String parsedKey)
            throws JSONException {
        String value=values.get(parsedKey);
        if (value!=null) card.put(field,Long.parseLong(value));
    }

    boolean add(YandexScreenParser.Candidate candidate) throws JSONException {
        if (candidate == null) return false;
        JSONObject card = toCard(candidate);
        if (card.length() == 0) return false;

        String number = card.optString("orderNumber");
        String key = number.isEmpty() ? "facts:" + card.toString() : "id:" + number;
        JSONObject previous = cards.get(key);
        if (previous == null) {
            if (cards.size() < LIMIT) cards.put(key, card);
            return true;
        }
        if (number.isEmpty()) return false;
        boolean changed = false;
        for (String field : new String[]{"startedAt", "completedAt", "status", "totalKopecks", "tipsKopecks", "bonusKopecks"}) {
            if (!card.has(field)) continue;
            if (!previous.has(field)) { previous.put(field, card.get(field)); changed = true; }
            else if (!previous.get(field).equals(card.get(field)) && !previous.optBoolean("conflict")) {
                previous.put("conflict", true);
                changed = true;
            }
        }
        return changed;
    }

    boolean complete(YandexScreenParser.Candidate candidate, String date) throws JSONException {
        JSONObject card=toCard(candidate);
        String number=card.optString("orderNumber");
        return complete(number.isEmpty()?card:cards.getOrDefault("id:"+number,card),date);
    }

    static boolean complete(JSONObject card, String date) {
        if (card.optBoolean("conflict") || !"COMPLETED".equals(card.optString("status"))
                || (!card.has("orderNumber") && !card.has("totalKopecks"))) return false;
        try {
            LocalDateTime start = LocalDateTime.parse(card.optString("startedAt"));
            LocalDateTime end = LocalDateTime.parse(card.optString("completedAt"));
            Duration duration = Duration.between(start, end);
            return date.equals(start.toLocalDate().toString()) && !duration.isNegative()
                    && duration.compareTo(Duration.ofHours(12)) <= 0;
        } catch (java.time.DateTimeException unknown) { return false; }
    }

    int complete(String date) {
        int count = 0;
        for (JSONObject card : cards.values()) if (complete(card,date)) count++;
        return count;
    }

    int size() { return cards.size(); }
    JSONArray snapshot() { return new JSONArray(cards.values()); }
}
