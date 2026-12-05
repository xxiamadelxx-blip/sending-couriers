package ru.courier.finance;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Selects a stronger reading of one frame, never pairs data from unrelated screens. */
final class LiveOrderReading {
    private LiveOrderReading() { }

    static boolean darkBackground(int... samples) {
        if (samples.length==0) return false;
        int dark=0;
        for (int luma:samples) if (luma<64) dark++;
        return dark*4>=samples.length*3;
    }

    /** Early return only for a complete, explicitly labelled card with a visible total. */
    static YandexScreenParser.Candidate fastDarkCard(YandexScreenParser.Candidate candidate,String date) {
        if (!LiveOrderCards.readFields(candidate).containsKey("total_kopecks")) return null;
        return prefer(null,candidate,date);
    }

    static boolean shouldFocus(String wholeText, YandexScreenParser.Candidate primary, String date) {
        if (primary != null) {
            Map<String,String> p=LiveOrderCards.readFields(primary);
            String n=p.get("order_number"), status=p.get("status");
            if ("CANCELLED".equals(status)) return false;
            boolean usable="COMPLETED".equals(status) && n!=null
                    && LiveOrderCards.readable(p.get("order_number_confidence"))
                    && LiveOrderCards.readable(p.get("time_pair_confidence"))
                    && LiveOrderCards.validTimePair(p.get("started_at"),p.get("completed_at"),date);
            return !usable;
        }
        // In the whole-screen pass, Tesseract can read the card heading but
        // miss both signatures used by the order parser. Never retry a list
        // solely because it contains the word "orders".
        String[] lines=wholeText.split("\\R");
        for (String line : lines) if (line.trim().equalsIgnoreCase("Заказ")) return true;
        return false;
    }

    static YandexScreenParser.Candidate prefer(YandexScreenParser.Candidate primary,
                                                YandexScreenParser.Candidate focused, String date) {
        if (focused==null) return primary;
        Map<String,String> f=LiveOrderCards.readFields(focused);
        Map<String,String> p=LiveOrderCards.readFields(primary);
        String id=f.get("order_number");
        // A new crop is not a reason to lower the acceptance threshold.
        if (id==null || !strong(f.get("order_number_confidence")) || !strong(f.get("time_pair_confidence"))
                || !"COMPLETED".equals(f.get("status"))
                || !LiveOrderCards.validTimePair(f.get("started_at"),f.get("completed_at"),date)) return primary;
        if ("CANCELLED".equals(p.get("status"))) return primary;
        String oldId=p.get("order_number");
        if (oldId!=null && strong(p.get("order_number_confidence")) && !oldId.equals(id)) return primary;
        if (strong(p.get("time_pair_confidence")) &&
                (different(p,f,"started_at") || different(p,f,"completed_at"))) return primary;
        if (!id.equals(oldId)) return focused;

        // A useful detail crop can omit the total. Only restore explicitly
        // recognized payments from the full frame with the same order ID.
        List<YandexScreenParser.Field> copy=new ArrayList<>(focused.fields);
        for (YandexScreenParser.Field field : primary.fields) {
            if (("total_kopecks".equals(field.name) || "tips_kopecks".equals(field.name)
                    || "bonus_kopecks".equals(field.name)) && !f.containsKey(field.name)) copy.add(field);
        }
        return new YandexScreenParser.Candidate(focused.candidateType,focused.ruleScore,copy);
    }

    private static boolean different(Map<String,String> a, Map<String,String> b, String key) {
        return a.containsKey(key) && b.containsKey(key) && !a.get(key).equals(b.get(key));
    }

    private static boolean strong(String score) {
        return score!=null && LiveOrderCards.readable(score);
    }
}
