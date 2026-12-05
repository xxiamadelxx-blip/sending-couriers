package ru.courier.finance;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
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
        if (readable(fields.get("order_number_confidence"))) card.put("orderNumber",fields.get("order_number"));
        else card.put("uncertainNumber",true);
        if (readable(fields.get("time_pair_confidence"))) {
            card.put("startedAt",fields.get("started_at"));
            card.put("completedAt",fields.get("completed_at"));
        } else card.put("uncertainTimes",true);
        card.put("status", fields.get("status"));
        putMoney(card,fields,"totalKopecks","total_kopecks");
        putMoney(card,fields,"tipsKopecks","tips_kopecks");
        putMoney(card,fields,"bonusKopecks","bonus_kopecks");
        return card;
    }

    static boolean readable(String score) {
        return score==null || Integer.parseInt(score)>=80;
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
        String key;
        if (!number.isEmpty()) key="id:"+number;
        else if (card.has("startedAt") && card.has("completedAt") && card.has("totalKopecks"))
            key="details:"+timePair(card)+":"+card.optLong("totalKopecks");
        else key="facts:"+card;
        JSONObject previous = cards.get(key);
        if (previous == null) {
            if (cards.size() < LIMIT) cards.put(key, card);
            return true;
        }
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

    String readyOrderNumber(YandexScreenParser.Candidate detail, String date) throws JSONException {
        if (detail==null) return null;
        String number=toCard(detail).optString("orderNumber");
        if (number.isEmpty()) return null;
        JSONObject current=cards.get("id:"+number);
        return current!=null && complete(current,date)?number:null;
    }

    static boolean complete(JSONObject card, String date) {
        if (card.optBoolean("conflict") || card.optBoolean("uncertainNumber") || !"COMPLETED".equals(card.optString("status"))
                || (!card.has("orderNumber") && !card.has("totalKopecks"))) return false;
        return validTimePair(card.optString("startedAt"),card.optString("completedAt"),date);
    }

    static boolean validTimePair(String started, String completed, String date) {
        if (started==null || completed==null || date==null) return false;
        try {
            LocalDateTime start = LocalDateTime.parse(started);
            LocalDateTime end = LocalDateTime.parse(completed);
            Duration duration = Duration.between(start, end);
            return date.equals(start.toLocalDate().toString()) && !duration.isNegative()
                    && duration.compareTo(Duration.ofHours(12)) <= 0;
        } catch (java.time.DateTimeException unknown) { return false; }
    }

    private static String timePair(JSONObject card) {
        return card.optString("startedAt")+"|"+card.optString("completedAt");
    }

    int complete(String date) {
        int count=0;
        Map<String,List<Long>> identified=new LinkedHashMap<>();
        for (JSONObject card : cards.values()) {
            if (!card.has("orderNumber") || !complete(card,date)) continue;
            count++;
            identified.computeIfAbsent(timePair(card),unused -> new ArrayList<>())
                    .add(card.has("totalKopecks")?card.optLong("totalKopecks"):null);
        }
        for (JSONObject card : cards.values()) {
            if (card.has("orderNumber") || !complete(card,date)) continue;
            List<Long> totals=identified.get(timePair(card));
            if (totals==null || (!totals.contains(null) && !totals.contains(card.optLong("totalKopecks")))) count++;
        }
        return count;
    }

    int size() { return cards.size(); }
    JSONArray snapshot() { return new JSONArray(cards.values()); }
}
