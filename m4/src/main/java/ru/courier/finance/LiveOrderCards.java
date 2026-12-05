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
    private static final String[] ESSENTIAL = {"startedAt","completedAt","status"};
    private static final String[] OPTIONAL_MONEY = {"totalKopecks","tipsKopecks","bonusKopecks"};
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
        String key = !number.isEmpty() ? "id:"+number
                : "partial:"+card.optString("startedAt")+"|"+card.optString("completedAt")+"|"
                    +card.optString("status")+"|"+card.optBoolean("uncertainNumber")+"|"+card.optBoolean("uncertainTimes");
        JSONObject previous = cards.get(key);
        if (previous == null) {
            if (cards.size() >= LIMIT) return false;
            cards.put(key,card);
            return true;
        }
        boolean changed = false;
        for (String field : ESSENTIAL) {
            if (!card.has(field)) continue;
            if (!previous.has(field)) { previous.put(field, card.get(field)); changed = true; }
            else if (!previous.get(field).equals(card.get(field)) && !previous.optBoolean("conflict")) {
                previous.put("conflict", true);
                changed = true;
            }
        }
        for (String field : OPTIONAL_MONEY) {
            String dispute=field+"Disputed";
            if (!card.has(field) || previous.optBoolean(dispute)) continue;
            if (!previous.has(field)) { previous.put(field,card.get(field)); changed=true; }
            else if (!previous.get(field).equals(card.get(field))) {
                previous.remove(field);
                previous.put(dispute,true);
                changed=true;
            }
        }
        return changed;
    }

    static boolean complete(JSONObject card, String date) {
        if (card.optBoolean("conflict") || card.optBoolean("uncertainNumber") || !"COMPLETED".equals(card.optString("status"))
                || card.optString("orderNumber").isEmpty()) return false;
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

    int complete(String date) {
        int count=0;
        for (JSONObject card : cards.values()) if (complete(card,date)) count++;
        return count;
    }

    int size() { return cards.size(); }
    JSONArray snapshot() { return new JSONArray(cards.values()); }
}
