package ru.courier.finance;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Deterministic OCR parser. Extracted values remain review candidates, never finance facts. */
public final class YandexScreenParser {
    public static final String VERSION = "yandex-pro-video-extract-v15";

    public enum ScreenType { ORDERS, INCOME, ACTIVITY, YANDEX_UNKNOWN, UNKNOWN }

    public static final class Field {
        public final String name;
        public final String valueType;
        public final String value;

        Field(String name, String valueType, String value) {
            this.name=name; this.valueType=valueType; this.value=value;
        }
    }

    public static final class Candidate {
        public final String candidateType;
        public final List<Field> fields;
        /** Deterministic rule score for ordering review candidates; not a calibrated probability. */
        public final float ruleScore;

        Candidate(String candidateType, float ruleScore, List<Field> fields) {
            this.candidateType=candidateType; this.ruleScore=ruleScore;
            this.fields=Collections.unmodifiableList(new ArrayList<>(fields));
        }

        public String toJson() {
            StringBuilder json=new StringBuilder("{\"type\":");
            appendQuoted(json,candidateType);
            json.append(",\"rule_score\":").append(String.format(Locale.ROOT,"%.2f",ruleScore));
            json.append(",\"fields\":{");
            for(int i=0;i<fields.size();i++) {
                if(i>0) json.append(',');
                Field field=fields.get(i);
                appendQuoted(json,field.name); json.append(":{\"type\":"); appendQuoted(json,field.valueType);
                json.append(",\"value\":");
                if("integer".equals(field.valueType) || "decimal".equals(field.valueType)) json.append(field.value);
                else appendQuoted(json,field.value);
                json.append('}');
            }
            return json.append("}}").toString();
        }

        /** Stable, local deduplication key for repeated frames from one recording. */
        public String stableKey() { return candidateType+"\n"+toJson(); }

        /** Stable identity for combining partial observations of the same order or slot. */
        String mergeKey() {
            if("ORDER_LIST_ROW".equals(candidateType)) {
                String time=null,occurrence="1",slot=null;
                for(Field field:fields) {
                    if("order_time".equals(field.name)) time=field.value;
                    else if("occurrence".equals(field.name)) occurrence=field.value;
                    else if("slot_id".equals(field.name)) slot=field.value;
                }
                if(time!=null) return candidateType+"\n"+String.valueOf(slot)+"\n"+time+"\n"+occurrence;
            }
            String identityField="SLOT_DETAIL".equals(candidateType)?"slot_id":
                ("ORDER_DETAIL".equals(candidateType)?"order_number":null);
            if(identityField==null) return stableKey();
            for(Field field:fields) if(identityField.equals(field.name)&&!field.value.isEmpty())
                return candidateType+"\n"+identityField+"\n"+field.value;
            if("ORDER_DETAIL".equals(candidateType)) {
                String started=null,completed=null,total=null;
                for(Field field:fields) {
                    if("started_at".equals(field.name)) started=field.value;
                    else if("completed_at".equals(field.name)) completed=field.value;
                    else if("total_kopecks".equals(field.name)) total=field.value;
                }
                if(started!=null||completed!=null)
                    return candidateType+"\ntime_pair\n"+String.valueOf(started)+"\n"
                        +String.valueOf(completed)+"\n"+String.valueOf(total);
            }
            return stableKey();
        }

        /** Combines non-conflicting fields while per-frame evidence remains stored separately. */
        Candidate mergeMissingFields(Candidate other) {
            if(other==null||!candidateType.equals(other.candidateType)) return this;
            LinkedHashMap<String,Field> merged=new LinkedHashMap<>();
            for(Field field:fields) merged.put(field.name,field);
            for(Field field:other.fields) {
                Field prior=merged.get(field.name);
                if(prior==null||other.ruleScore>ruleScore&&sameFieldValue(field.name,prior,field)) merged.put(field.name,field);
            }
            return new Candidate(candidateType,Math.max(ruleScore,other.ruleScore),new ArrayList<>(merged.values()));
        }

        private static boolean sameFieldValue(String name,Field a,Field b) {
            // OCR candidate values can conflict when a distant slot total was
            // mistakenly associated with a row. Keep the best-scored reading.
            return "amount_kopecks".equals(name)||"demand_coefficient".equals(name);
        }
    }

    public static final class Result {
        public final ScreenType screenType;
        public final boolean reviewRequired;
        public final String reason;
        public final List<Candidate> candidates;

        private Result(ScreenType screenType, boolean reviewRequired, String reason, List<Candidate> candidates) {
            this.screenType=screenType; this.reviewRequired=reviewRequired; this.reason=reason;
            this.candidates=Collections.unmodifiableList(new ArrayList<>(candidates));
        }
    }

    private static final Pattern CURRENCY_AMOUNT=Pattern.compile(
        "(?<![\\p{N}])([-+−–—]?\\s*(?:\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?)\\s*(?:₽|руб(?:лей|ля)?\\.?|р\\.?|p)(?![\\p{L}])",
        Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
    private static final Pattern BARE_AMOUNT=Pattern.compile(
        "^\\s*([-+−]?\\s*(?:\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?)\\s*$");
    // OCR can render the ruble glyph as one isolated digit after a decimal amount.
    // Accept this only in an already identified money label/row context.
    private static final Pattern BARE_AMOUNT_WITH_OCR_CURRENCY=Pattern.compile(
        "^\\s*([-+−–—]?\\s*(?:\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d+)[.,]\\d{2})\\s*\\d\\s*(?:[>›»])?\\s*$");
    private static final Pattern DECIMAL=Pattern.compile("(?<![\\p{L}\\p{N}])([0-9]{1,3}(?:[.,][0-9]{1,4})?)(?![\\p{L}\\p{N}])");
    private static final Pattern TIME_PREFIX=Pattern.compile("^\\s*[•·|>›]*\\s*([01]?\\d|2[0-3])[:.]([0-5]\\d)(?!\\d)(.*)$");
    private static final Pattern DATE_TIME=Pattern.compile("(?<!\\d)(20\\d{2})[./-](\\d{1,2})[./-](\\d{1,2})\\s+([0-2]?\\d):([0-5]\\d)(?!\\d)");
    private static final Pattern DAY_FIRST_DATE_TIME=Pattern.compile("(?<!\\d)(\\d{1,2})[./-](\\d{1,2})[./-](20\\d{2})\\s+([0-2]?\\d):([0-5]\\d)(?!\\d)");
    private static final Pattern HOCR_START_TAG=Pattern.compile("<(?:div|span)\\b([^>]*)>",Pattern.CASE_INSENSITIVE);
    // hOCR nests ocrx_word spans inside ocr_line spans. Match only leaf spans:
    // starting at an outer span would consume the first word's closing tag.
    private static final Pattern HOCR_WORD_SPAN=Pattern.compile("<span\\b([^>]*)>([^<>]*)</span>",Pattern.CASE_INSENSITIVE|Pattern.DOTALL);
    private static final Pattern HOCR_ATTRIBUTE=Pattern.compile("(?i)(?:^|\\s)([a-z_:][-a-z0-9_:]*)\\s*=\\s*(['\"])(.*?)\\2");
    private static final Pattern HOCR_BBOX=Pattern.compile("(?:^|\\s)bbox\\s+(\\d+)\\s+(\\d+)\\s+(\\d+)\\s+(\\d+)(?:[;\\s]|$)");
    private static final Pattern HOCR_TIME_WORD=Pattern.compile("^((?:[01]?\\d|2[0-3])[:.]([0-5]\\d))\\d?$");
    private static final Pattern HOCR_DECIMAL_MONEY=Pattern.compile("(?<!\\d)\\d+[.,]\\d{2}(?!\\d)");
    private static final Pattern SLOT_TIME_RANGE=Pattern.compile(
        "(?<!\\d)([01]?\\d|2[0-3])[:.]([0-5]\\d)\\s*(?:[—–−]|-|\\bto\\b)\\s*([01]?\\d|2[0-3])[:.]([0-5]\\d)(?!\\d)",
        Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);

    private YandexScreenParser() { }

    public static Result parse(String ocrText) {
        return parse(ocrText,null);
    }

    /** Prefer a complete card-region reading over conflicting full-screen OCR fields. */
    public static Result withFocusedOrderDetail(Result primary,String focusedText,String focusedHocr) {
        if(primary==null||focusedText==null||focusedText.isEmpty()) return primary;
        Result focused=parse("Заказ\n"+focusedText,focusedHocr);
        List<Candidate> accepted=new ArrayList<>(primary.candidates);
        boolean changed=false;
        for(Candidate detail:focused.candidates) {
            if(!"ORDER_DETAIL".equals(detail.candidateType)
                    ||!"COMPLETED".equals(fieldValue(detail,"status"))) continue;
            String number=fieldValue(detail,"order_number");
            if(number==null||!number.matches("[0-9]{6}-[0-9]{4,}")) continue;
            LocalDateTime start,end;
            try {
                start=LocalDateTime.parse(fieldValue(detail,"started_at"));
                end=LocalDateTime.parse(fieldValue(detail,"completed_at"));
            } catch(Exception incomplete) { continue; }
            java.time.Duration duration=java.time.Duration.between(start,end);
            // The report shows minutes, not seconds: equal displayed minutes
            // do not mean that the actual delivery had zero duration.
            if(duration.isNegative()||duration.compareTo(java.time.Duration.ofHours(12))>0) continue;
            Integer focusedIdConfidence=integerField(detail,"order_number_confidence");
            Integer focusedTimeConfidence=integerField(detail,"time_pair_confidence");
            boolean conflicting=false;
            for(Candidate prior:primary.candidates) if("ORDER_DETAIL".equals(prior.candidateType)) {
                String priorNumber=fieldValue(prior,"order_number");
                if(priorNumber!=null&&priorNumber.matches("[0-9]{6}-[0-9]{4,}")&&!priorNumber.equals(number)) {
                    Integer priorConfidence=integerField(prior,"order_number_confidence");
                    if(focusedIdConfidence==null||focusedIdConfidence<80
                            ||priorConfidence!=null&&focusedIdConfidence<=priorConfidence) conflicting=true;
                }
                String priorEnd=fieldValue(prior,"completed_at");
                if(priorEnd!=null&&!priorEnd.equals(fieldValue(detail,"completed_at"))) {
                    Integer priorConfidence=integerField(prior,"time_pair_confidence");
                    if(focusedTimeConfidence==null||focusedTimeConfidence<80
                            ||priorConfidence!=null&&focusedTimeConfidence<=priorConfidence) conflicting=true;
                }
            }
            if(conflicting) continue;
            // The focused crop usually excludes the total at the top of the
            // card. Preserve a full-screen total only when it belongs to the
            // same order and all available readings agree.
            if(fieldValue(detail,"total_kopecks")==null) {
                Field total=null; boolean disagree=false;
                for(Candidate prior:primary.candidates) {
                    if(!"ORDER_DETAIL".equals(prior.candidateType)
                            ||!number.equals(fieldValue(prior,"order_number"))) continue;
                    for(Field field:prior.fields) if("total_kopecks".equals(field.name)) {
                        if(total!=null&&!total.value.equals(field.value)) disagree=true;
                        else total=field;
                    }
                }
                if(total!=null&&!disagree) {
                    List<Field> fields=new ArrayList<>(detail.fields); fields.add(total);
                    detail=new Candidate(detail.candidateType,detail.ruleScore,fields);
                }
            }
            accepted.removeIf(prior->"ORDER_DETAIL".equals(prior.candidateType));
            accepted.add(detail);
            changed=true;
        }
        return !changed?primary
            :new Result(primary.screenType,primary.reviewRequired,primary.reason,accepted);
    }

    private static String fieldValue(Candidate candidate,String name) {
        for(Field field:candidate.fields) if(name.equals(field.name)) return field.value;
        return null;
    }

    private static Integer integerField(Candidate candidate,String name) {
        try { String value=fieldValue(candidate,name);return value==null?null:Integer.valueOf(value); }
        catch(NumberFormatException invalid) { return null; }
    }

    /** Parses regular OCR text plus optional Tesseract hOCR word coordinates. */
    public static Result parse(String ocrText,String hocrText) {
        String[] lines=lines(ocrText);
        String text=normalize(ocrText);
        if(text.isEmpty()) return result(ScreenType.UNKNOWN,true,"empty_ocr",lines);

        boolean yandex=containsAny(text,"яндекс про","yandex pro","таксометр","заказы сегодня");
        boolean orders=containsAny(text,"заказ","orders","активные заказы");
        boolean slot=containsAny(text,"слот","тип слота","информация по слоту");
        boolean orderDetails=containsAny(text,"номер заказа","коэффициент спроса");
        boolean demandCoefficient=containsAny(text,"коэффициент спроса","коэф");
        boolean income=containsAny(text,"доход","заработано","выплата","income","earnings","вознаграждение");
        boolean incomeBreakdown=containsAny(text,"вознаграждение")&&containsAny(text,"комиссия партнера");
        boolean activity=containsAny(text,"на линии","активность","смена","online","activity");
        boolean repeatedOrderRows=countTimedMoneyRows(lines)>=3;
        boolean slotLedger=repeatedOrderRows&&!income&&hasStandaloneNumericId(lines);

        ScreenType screen;
        String reason;
        if(orderDetails
            ||(orders&&(yandex||containsAny(text,"на линии","заказы сегодня")||slot))
            ||(slot&&(demandCoefficient||containsAny(text,"информация по слоту","тип слота")))
            ||(!income&&demandCoefficient&&repeatedOrderRows)
            // Russian screen labels are often transliterated by OCR (for example
            // "Слот" -> "Cnor", "заказы" -> "3aka3bl"). A slot id plus at
            // least three time-and-money rows is a strong structural signature.
            ||slotLedger) {
            screen=ScreenType.ORDERS; reason="order_screen_signature";
        } else if(income&&(yandex||incomeBreakdown)) {
            screen=ScreenType.INCOME; reason="income_screen_signature";
        } else if(activity&&yandex) {
            screen=ScreenType.ACTIVITY; reason="activity_screen_signature";
        } else if(yandex) {
            screen=ScreenType.YANDEX_UNKNOWN; reason="unclassified_yandex_screen";
        } else {
            screen=ScreenType.UNKNOWN; reason="unknown_screen_signature";
        }

        List<Candidate> candidates=new ArrayList<>();
        if(screen==ScreenType.ORDERS) {
            addOrderDetail(lines,hocrText,candidates,true);
            String slotId=addSlotDetail(lines,hocrText,candidates);
            int before=candidates.size();
            addOrderRowsFromHocr(hocrText,slotId,candidates);
            if(candidates.size()==before) addOrderRows(lines,slotId,candidates);
        } else if(screen==ScreenType.INCOME) {
            addIncomeSummary(lines,candidates);
            addIncomeRows(lines,candidates);
        }
        if(screen!=ScreenType.UNKNOWN&&screen!=ScreenType.YANDEX_UNKNOWN&&candidates.isEmpty())
            reason=screen==ScreenType.ORDERS?"order_screen_no_fields":"income_screen_no_fields";
        else if(!candidates.isEmpty()) reason=screen==ScreenType.ORDERS?"order_fields_extracted":"income_fields_extracted";
        return new Result(screen,screen==ScreenType.UNKNOWN||screen==ScreenType.YANDEX_UNKNOWN,reason,candidates);
    }

    private static final class HocrPage {
        final int left,top,right,bottom;
        HocrPage(int left,int top,int right,int bottom) { this.left=left;this.top=top;this.right=right;this.bottom=bottom; }
        int width() { return right-left; }
        int height() { return bottom-top; }
    }

    private static final class HocrWord {
        final String text;
        final int left,top,right,bottom,confidence;
        HocrWord(String text,int left,int top,int right,int bottom,int confidence) {
            this.text=text;this.left=left;this.top=top;this.right=right;this.bottom=bottom;this.confidence=confidence;
        }
        int centerX() { return (left+right)/2; }
        int centerY() { return (top+bottom)/2; }
        int height() { return bottom-top; }
    }

    /**
     * Tesseract sometimes emits the left time column and right money column as separate
     * text blocks. hOCR retains word boxes, so pair values on the same visible row.
     */
    private static int addOrderRowsFromHocr(String hocr,String slotId,List<Candidate> out) {
        if(hocr==null||hocr.trim().isEmpty()) return 0;
        HocrPage page=null;
        Matcher tags=HOCR_START_TAG.matcher(hocr);
        while(tags.find()) {
            String classes=attribute(tags.group(1),"class");
            if(classes==null||!classes.matches(".*\\bocr_page\\b.*")) continue;
            Matcher bbox=HOCR_BBOX.matcher(attribute(tags.group(1),"title")==null?"":attribute(tags.group(1),"title"));
            if(bbox.find()) {
                page=new HocrPage(parseInt(bbox.group(1)),parseInt(bbox.group(2)),parseInt(bbox.group(3)),parseInt(bbox.group(4)));
                break;
            }
        }
        if(page==null||page.width()<=0||page.height()<=0) return 0;

        List<HocrWord> words=new ArrayList<>();
        Matcher spans=HOCR_WORD_SPAN.matcher(hocr);
        while(spans.find()) {
            String classes=attribute(spans.group(1),"class");
            if(classes==null||!classes.matches(".*\\bocrx_word\\b.*")) continue;
            String title=attribute(spans.group(1),"title");
            Matcher bbox=HOCR_BBOX.matcher(title==null?"":title);
            if(!bbox.find()) continue;
            int confidence=0;
            Matcher confidenceMatcher=Pattern.compile("(?:^|\\s)x_wconf\\s+(\\d+)(?:\\s|$)").matcher(title);
            if(confidenceMatcher.find()) confidence=parseInt(confidenceMatcher.group(1));
            String word=decodeHocrText(spans.group(2).replaceAll("<[^>]*>"," ")).trim();
            if(word.isEmpty()) continue;
            words.add(new HocrWord(word,parseInt(bbox.group(1)),parseInt(bbox.group(2)),
                parseInt(bbox.group(3)),parseInt(bbox.group(4)),confidence));
        }

        int width=page.width(),height=page.height();
        List<HocrWord> times=new ArrayList<>(),amounts=new ArrayList<>();
        for(HocrWord word:words) {
            int x=word.centerX()-page.left,y=word.centerY()-page.top;
            if(x<width*0.40&&y>height*0.12&&y<height*0.91) {
                String token=word.text.replaceAll("[^0-9:.]","");
                Matcher time=HOCR_TIME_WORD.matcher(token);
                if(time.matches()) times.add(word);
            }
            if(x>width*0.60&&y>height*0.12&&y<height*0.91&&parseRowMoney(word.text)!=null) amounts.add(word);
        }
        Collections.sort(times,(a,b)->Integer.compare(a.centerY(),b.centerY()));
        Map<String,Integer> occurrences=new java.util.HashMap<>();
        int added=0;
        for(HocrWord time:times) {
            String token=time.text.replaceAll("[^0-9:.]","");
            Matcher match=HOCR_TIME_WORD.matcher(token);
            if(!match.matches()) continue;
            HocrWord nearest=null;int nearestDistance=Integer.MAX_VALUE,bestMoneyPriority=-1;
            for(HocrWord amount:amounts) {
                int distance=Math.abs(time.centerY()-amount.centerY());
                int tolerance=Math.max(8,(time.height()+amount.height())/2+4);
                int priority=HOCR_DECIMAL_MONEY.matcher(amount.text).find()?1:0;
                // The ruble glyph can become an isolated "2" closer to the time's
                // baseline than the real "100,00" amount. Prefer a decimal money
                // word on the same row before comparing vertical distance.
                if(distance<=tolerance&&(priority>bestMoneyPriority
                        ||priority==bestMoneyPriority&&distance<nearestDistance)) {
                    nearest=amount;nearestDistance=distance;bestMoneyPriority=priority;
                }
            }
            if(nearest==null) continue;
            Long kopecks=parseRowMoney(nearest.text);
            if(kopecks==null) continue;
            String normalizedTime=match.group(1).replace('.',':');
            String occurrenceKey=String.valueOf(slotId)+"\n"+normalizedTime;
            int occurrence=occurrences.containsKey(occurrenceKey)?occurrences.get(occurrenceKey)+1:1;
            occurrences.put(occurrenceKey,occurrence);
            CandidateBuilder candidate=new CandidateBuilder("ORDER_LIST_ROW",0.90f);
            candidate.add("order_time","time",normalizedTime);
            addMoney(candidate,"amount_kopecks",kopecks);
            addText(candidate,"slot_id",slotId);
            candidate.add("occurrence","integer",String.valueOf(occurrence));
            addIfPresent(out,candidate);added++;
        }
        return added;
    }

    private static String attribute(String attributes,String name) {
        if(attributes==null) return null;
        Matcher matcher=HOCR_ATTRIBUTE.matcher(attributes);
        while(matcher.find()) if(name.equalsIgnoreCase(matcher.group(1))) return matcher.group(3);
        return null;
    }

    private static String decodeHocrText(String value) {
        StringBuilder output=new StringBuilder();
        Matcher entities=Pattern.compile("&(#(?:x[0-9a-f]+|\\d+)|amp|quot|apos|lt|gt);",Pattern.CASE_INSENSITIVE).matcher(value);
        int position=0;
        while(entities.find()) {
            output.append(value,position,entities.start());
            String entity=entities.group(1);
            try {
                if(entity.charAt(0)=='#') {
                    String number=entity.substring(1);
                    int codePoint=number.startsWith("x")||number.startsWith("X")
                        ?Integer.parseInt(number.substring(1),16):Integer.parseInt(number);
                    output.appendCodePoint(codePoint);
                } else if("amp".equalsIgnoreCase(entity)) output.append('&');
                else if("quot".equalsIgnoreCase(entity)) output.append('"');
                else if("apos".equalsIgnoreCase(entity)) output.append('\'');
                else if("lt".equalsIgnoreCase(entity)) output.append('<');
                else if("gt".equalsIgnoreCase(entity)) output.append('>');
            } catch(Exception ignored) { output.append(entities.group()); }
            position=entities.end();
        }
        return output.append(value.substring(position)).toString();
    }

    private static Result result(ScreenType type,boolean review,String reason,String[] lines) {
        return new Result(type,review,reason,Collections.<Candidate>emptyList());
    }

    /** The live path accepts only labelled timestamps, including partial card fragments. */
    static Candidate liveOrderDetail(String text,String hocr) {
        List<Candidate> candidates=new ArrayList<>(1);
        addOrderDetail(lines(text),hocr,candidates,false);
        return candidates.isEmpty()?null:candidates.get(0);
    }

    private static void addOrderDetail(String[] lines,String hocr,List<Candidate> out,boolean recoverStart) {
        if(!containsLine(lines,"номер заказа")&&!containsLine(lines,"коэффициент спроса")) return;
        String orderNumber=valueAfter(lines,"номер\\s+заказа");
        String status=valueAfter(lines,"статус");
        // A full order card can lose the left-hand "Статус" label while the
        // completed value remains clear in the right-hand column. Do not
        // mistake the "Завершение" timestamp label for a completed status.
        if(status==null) for(String line:lines) {
            String value=normalize(line);
            boolean completed=recoverStart
                    ? value.contains("завершён")||value.contains("завершен")
                    : "COMPLETED".equals(liveOrderStatus(value));
            if(completed) { status="Завершён";break; }
        }
        String coefficient=valueAfter(lines,"коэффициент\\s+спроса|коэф(?:ф)?\\.?(?:\\s+спроса)?");
        String started=valueAfter(lines,"начало|время\\s+начала");
        String completed=valueAfter(lines,"завершение|окончание|время\\s+завершения");
        String startedAt=parseDateTime(started),completedAt=parseDateTime(completed);
        // OCR can corrupt the "Начало" label while leaving both visible
        // timestamps intact. Only recover an earlier date when the explicit
        // completion label anchors the later of exactly two dates on the card.
        if(recoverStart&&startedAt==null&&completedAt!=null) {
            java.util.LinkedHashSet<String> dates=new java.util.LinkedHashSet<>();
            for(String line:lines) {
                String value=parseDateTime(line);
                if(value!=null) dates.add(value);
            }
            if(dates.size()==2) {
                String earlier=java.util.Collections.min(dates),later=java.util.Collections.max(dates);
                if(later.equals(completedAt)&&earlier.compareTo(later)<0) startedAt=earlier;
            }
        }

        CandidateBuilder candidate=new CandidateBuilder("ORDER_DETAIL",0.92f);
        String extractedOrderNumber=extractOrderId(orderNumber);
        addText(candidate,"order_number",extractedOrderNumber);
        Integer orderNumberConfidence=hocrOrderNumberConfidence(hocr,extractedOrderNumber);
        if(orderNumberConfidence!=null)
            candidate.add("order_number_confidence","integer",String.valueOf(orderNumberConfidence));
        addText(candidate,"status",recoverStart?normalizeStatus(status):liveOrderStatus(status));
        Long totalKopecks=recoverStart ? parseLabeledMoney(valueAfter(lines,"итого")) : liveOrderTotal(lines,hocr);
        if(recoverStart&&totalKopecks==null) totalKopecks=hocrOrderDetailTotal(hocr);
        addMoney(candidate,"total_kopecks",totalKopecks);
        if(!recoverStart) {
            addMoney(candidate,"tips_kopecks",parseLabeledMoney(valueAfter(lines,"чаевые")));
            addMoney(candidate,"bonus_kopecks",parseLabeledMoney(valueAfter(lines,"бонус(?:ы)?|доплата")));
        }
        addDecimal(candidate,"demand_coefficient",parseDecimal(coefficient));
        addDateTime(candidate,"started_at",startedAt);
        addDateTime(candidate,"completed_at",completedAt);
        Integer startConfidence=hocrDateTimeConfidence(hocr,"начало|время\\s+начала",startedAt);
        Integer endConfidence=hocrDateTimeConfidence(hocr,"завершение|окончание|время\\s+завершения",completedAt);
        if(startConfidence!=null&&endConfidence!=null)
            candidate.add("time_pair_confidence","integer",String.valueOf(Math.min(startConfidence,endConfidence)));
        addIfPresent(out,candidate);
    }

    private static String liveOrderStatus(String value) {
        if(value==null) return null;
        switch(normalize(value)) {
            case "завершен": case "завершено": case "заказ завершен":
            case "выполнен": case "выполнено": case "заказ выполнен": case "completed":
                return "COMPLETED";
            case "отменен": case "отменено": case "заказ отменен": case "cancelled":
                return "CANCELLED";
            default:
                return null;
        }
    }

    /** Confidence of the date/time digits beside a recognized hOCR label. */
    private static Integer hocrDateTimeConfidence(String hocr,String labelRegex,String expected) {
        if(expected==null||hocr==null||hocr.isEmpty()) return null;
        Pattern labelPattern=Pattern.compile("^(?:"+labelRegex+")$",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        List<HocrWord> words=parseHocrWords(hocr);
        List<HocrWord> labels=new ArrayList<>(),dates=new ArrayList<>(),times=new ArrayList<>();
        for(HocrWord word:words) {
            String normalized=normalize(word.text).replaceAll("[^\\p{L} ]","").trim();
            if(labelPattern.matcher(normalized).matches()) labels.add(word);
            String token=word.text.replaceAll("[^0-9:./-]","");
            if(token.matches("20[0-9]{2}[./-][0-9]{2}[./-][0-9]{2}")) dates.add(word);
            if(token.matches("[0-9]{1,2}[:.][0-9]{2}")) times.add(word);
        }
        int bestDistance=Integer.MAX_VALUE;Integer bestConfidence=null;
        for(HocrWord label:labels) for(HocrWord date:dates) for(HocrWord time:times) {
            int rowDistance=Math.abs(date.centerY()-time.centerY());
            if(rowDistance>Math.max(12,(date.height()+time.height())/2+5)) continue;
            String parsed=parseDateTime(date.text+" "+time.text);
            if(!expected.equals(parsed)) continue;
            int center=(date.centerY()+time.centerY())/2;
            int labelDistance=Math.abs(center-label.centerY());
            if(labelDistance>Math.max(48,label.height()*3)) continue;
            int confidence=Math.min(date.confidence,time.confidence);
            if(confidence>0&&labelDistance<bestDistance) {
                bestDistance=labelDistance;bestConfidence=confidence;
            }
        }
        return bestConfidence;
    }

    private static Integer hocrOrderNumberConfidence(String hocr,String expected) {
        if(expected==null||hocr==null||hocr.isEmpty()) return null;
        int best=0;
        for(HocrWord word:parseHocrWords(hocr)) {
            String number=extractOrderId(word.text);
            if(expected.equals(number)&&word.confidence>best) best=word.confidence;
        }
        return best>0?best:null;
    }

    private static String addSlotDetail(String[] lines,String hocr,List<Candidate> out) {
        int headerIndex=slotHeaderIndex(lines);
        if(!containsLine(lines,"слот")&&headerIndex<0) return null;
        String header=headerIndex>=0?lines[headerIndex]:valueAfter(lines,"слот");
        String type=valueAfter(lines,"тип\\s+слота");
        String status=valueAfter(lines,"статус");
        String started=valueAfter(lines,"начало|время\\s+начала");
        String completed=valueAfter(lines,"завершение|окончание|время\\s+завершения");
        String slotId=slotId(lines);
        Long amount=parseLabeledMoney(header);
        if(amount==null) amount=parseLabeledMoney(slotTitleAmount(header));
        // A bare "Заказы" list heading is followed by a delivery row. Do not
        // borrow that next line's amount as if it were the slot subtotal.
        String orderTotalText=valueOnSameLine(lines,"заказы");
        Long orderTotal=parseLabeledMoney(orderTotalText);
        if(orderTotal==null) orderTotal=hocrMoneyAlignedToLabel(hocr,"заказы");
        Long tips=hocrMoneyAlignedToLabel(hocr,"чаевые");
        String orderCount=parseSlotOrderCount(lines);
        String distanceKm=parseDistanceKm(lines);

        CandidateBuilder candidate=new CandidateBuilder("SLOT_DETAIL",0.90f);
        addText(candidate,"slot_id",slotId);
        addMoney(candidate,"slot_total_kopecks",amount);
        addMoney(candidate,"slot_order_total_kopecks",orderTotal);
        addMoney(candidate,"slot_tips_kopecks",tips);
        addInteger(candidate,"slot_order_count",orderCount);
        addDecimal(candidate,"distance_km",distanceKm);
        addText(candidate,"slot_type",normalizeSlotType(type));
        addText(candidate,"status",normalizeStatus(status));
        addDateTime(candidate,"started_at",parseDateTime(started));
        addDateTime(candidate,"completed_at",parseDateTime(completed));
        String[] slotRange=slotTimeRange(lines,headerIndex);
        if(slotRange!=null) {
            candidate.add("slot_start_time","time",slotRange[0]);
            candidate.add("slot_end_time","time",slotRange[1]);
        }
        addIfPresent(out,candidate);
        return slotId;
    }

    /**
     * Yandex's summary card often displays only "07:30 — 22:00", without a
     * date. Preserve those clock values as a range; the fact writer resolves
     * the calendar date from explicit evidence before importing anything.
     */
    private static String[] slotTimeRange(String[] lines,int headerIndex) {
        int start=headerIndex>=0?headerIndex:0;
        int end=Math.min(lines.length,start+8);
        for(int i=start;i<end;i++) {
            String text=lines[i];
            if(i+1<end) text=text+" "+lines[i+1];
            Matcher range=SLOT_TIME_RANGE.matcher(text);
            if(!range.find()) continue;
            return new String[] {
                two(range.group(1))+":"+range.group(2),
                two(range.group(3))+":"+range.group(4)
            };
        }
        return null;
    }

    /** Recover currency amounts whose ruble glyph was corrupted by OCR. */
    private static Long hocrMoneyAlignedToLabel(String hocr,String labelText) {
        HocrPage page=parseHocrPage(hocr);
        if(page==null||page.width()<=0||page.height()<=0) return null;
        String label=normalize(labelText);
        HocrWord labelWord=null;
        for(HocrWord word:parseHocrWords(hocr))
            if(normalize(word.text).equals(label)) { labelWord=word; break; }
        if(labelWord==null) return null;
        HocrWord best=null;Long bestAmount=null;int bestDistance=Integer.MAX_VALUE;
        for(HocrWord word:parseHocrWords(hocr)) {
            int x=word.centerX()-page.left,y=word.centerY()-page.top;
            if(x<page.width()*0.55||word.centerX()<=labelWord.right) continue;
            int distance=Math.abs(word.centerY()-labelWord.centerY());
            // Recover a summary amount only when the value shares the label's
            // visual row. A first order-row amount directly below the "Заказы"
            // heading is not the slot subtotal.
            int tolerance=Math.max(12,Math.min(28,(word.height()+labelWord.height())/2+3));
            Long amount=parseHocrMoneyToken(word.text);
            if(amount==null||distance>tolerance) continue;
            if(distance<bestDistance) { best=word;bestAmount=amount;bestDistance=distance; }
        }
        return best==null?null:bestAmount;
    }

    private static Long liveOrderTotal(String[] lines,String hocr) {
        Long aligned=alignedOrderTotal(hocr);
        if(aligned!=null) return aligned;
        for(String line:lines) {
            String amount=valueAfterInline(line,"итого(?=\\s|[:：]|$)");
            if(amount!=null) return parseLabeledMoney(amount);
        }
        return null;
    }

    /** OCR may emit the right column later in its text; prefer the actual row over screen position. */
    private static Long alignedOrderTotal(String hocr) {
        HocrPage page=parseHocrPage(hocr);
        if(page==null||page.width()<=0) return null;
        List<HocrWord> words=parseHocrWords(hocr), row=new ArrayList<>();
        HocrWord label=null;
        for(HocrWord word:words) if(normalize(word.text).equals("итого")) {
            if(label!=null) return null;
            label=word;
        }
        if(label==null) return null;
        for(HocrWord word:words) {
            if(word.left<=label.right||word.centerX()-page.left<page.width()*.5) continue;
            if(Math.abs(word.centerY()-label.centerY())>Math.max(1,label.height()/2)) continue;
            if(word.text.matches(".*[0-9].*")) row.add(word);
        }
        row.sort((a,b)->Integer.compare(a.left,b.left));
        StringBuilder text=new StringBuilder();
        Long result=null;
        for(int i=0;i<row.size();i++) {
            HocrWord word=row.get(i);
            if(result!=null) {
                // A separately read ruble glyph can look like one trailing digit.
                if(i!=row.size()-1||!word.text.matches("[0-9]")) return null;
                continue;
            }
            if(text.length()>0) text.append(' ');
            // The ruble symbol can appear as trailing punctuation; only strip
            // that suffix on the geometrically anchored total row.
            text.append(word.text.replaceFirst("\\?$",""));
            if(parseHocrMoneyToken(word.text)!=null) {
                result=parseLabeledMoney(text.toString());
                if(result==null) return null;
            }
        }
        return result;
    }

    /** On an order-detail screen the payout is the first right-column money value below the address block. */
    private static Long hocrOrderDetailTotal(String hocr) {
        HocrPage page=parseHocrPage(hocr);
        if(page==null||page.width()<=0||page.height()<=0) return null;
        HocrWord best=null;Long bestAmount=null;
        for(HocrWord word:parseHocrWords(hocr)) {
            int x=word.centerX()-page.left,y=word.centerY()-page.top;
            if(x<page.width()*0.60||y<page.height()*0.18||y>page.height()*0.43) continue;
            Long amount=parseHocrMoneyToken(word.text);
            if(amount!=null&&(best==null||word.centerY()<best.centerY())) { best=word;bestAmount=amount; }
        }
        return best==null?null:bestAmount;
    }

    private static Long parseHocrMoneyToken(String value) {
        if(value==null) return null;
        String numeric=value.replaceAll("[^0-9,.+−-]","");
        if(!numeric.matches("[-+−]?(?:\\d{1,3}(?:[ ,\\u00a0\\u202f]\\d{3})+|\\d+)[.,]\\d{2}")) {
            // In money-label rows Tesseract can append the ruble icon as one
            // trailing digit (for example, "100,002"). Keep the two decimals
            // and discard only that single OCR currency glyph.
            Matcher ocrCurrency=Pattern.compile("^([-+−]?(?:\\d{1,3}(?:[ ,\\u00a0\\u202f]\\d{3})+|\\d+)[.,]\\d{2})\\d$").matcher(numeric);
            if(!ocrCurrency.matches()) return null;
            numeric=ocrCurrency.group(1);
        }
        return toKopecks(numeric);
    }

    private static HocrPage parseHocrPage(String hocr) {
        if(hocr==null||hocr.trim().isEmpty()) return null;
        Matcher tags=HOCR_START_TAG.matcher(hocr);
        while(tags.find()) {
            String classes=attribute(tags.group(1),"class");
            if(classes==null||!classes.matches(".*\\bocr_page\\b.*")) continue;
            String title=attribute(tags.group(1),"title");
            Matcher bbox=HOCR_BBOX.matcher(title==null?"":title);
            if(bbox.find()) return new HocrPage(parseInt(bbox.group(1)),parseInt(bbox.group(2)),
                parseInt(bbox.group(3)),parseInt(bbox.group(4)));
        }
        return null;
    }

    private static List<HocrWord> parseHocrWords(String hocr) {
        List<HocrWord> words=new ArrayList<>();
        if(hocr==null||hocr.trim().isEmpty()) return words;
        Matcher spans=HOCR_WORD_SPAN.matcher(hocr);
        while(spans.find()) {
            String classes=attribute(spans.group(1),"class");
            if(classes==null||!classes.matches(".*\\bocrx_word\\b.*")) continue;
            String title=attribute(spans.group(1),"title");
            Matcher bbox=HOCR_BBOX.matcher(title==null?"":title);
            if(!bbox.find()) continue;
            int confidence=0;
            Matcher confidenceMatcher=Pattern.compile("(?:^|\\s)x_wconf\\s+(\\d+)(?:\\s|$)").matcher(title);
            if(confidenceMatcher.find()) confidence=parseInt(confidenceMatcher.group(1));
            String word=decodeHocrText(spans.group(2).replaceAll("<[^>]*>"," ")).trim();
            if(!word.isEmpty()) words.add(new HocrWord(word,parseInt(bbox.group(1)),parseInt(bbox.group(2)),
                parseInt(bbox.group(3)),parseInt(bbox.group(4)),confidence));
        }
        return words;
    }

    private static void addOrderRows(String[] lines,String slotId,List<Candidate> out) {
        java.util.Map<String,Integer> occurrences=new java.util.HashMap<>();
        for(int i=0;i<lines.length;i++) {
            // The Android status bar starts with the device clock and may contain
            // a second clock from a screen recording. Never join it to the slot
            // summary amount on the next OCR line and misread it as an order.
            if(i==0&&countClockTokens(lines[i])>=2) continue;
            Matcher time=TIME_PREFIX.matcher(lines[i]);
            if(!time.matches()) continue;
            if(time.group(3).trim().matches("^[-–—].*")) continue;
            // Strip the clock first so "12:34 100 ₽" cannot be misread as "34 100 ₽".
            Long amount=parseRowMoney(time.group(3)); String coefficient=null;
            int amountDistance=amount==null?Integer.MAX_VALUE:0;
            if(normalize(lines[i]).contains("коэф")) coefficient=parseDecimal(valueAfterInline(lines[i],".*?коэф(?:ф)?\\.?(?:\\s+спроса)?"));
            for(int j=i+1;j<lines.length&&j<=i+3;j++) {
                if(TIME_PREFIX.matcher(lines[j]).matches()||isSectionBoundary(lines[j])) break;
                if(amount==null) { amount=parseRowMoney(lines[j]); if(amount!=null) amountDistance=j-i; }
                if(coefficient==null&&normalize(lines[j]).startsWith("коэф"))
                    coefficient=parseDecimal(valueAfterInline(lines[j],"коэф(?:ф)?\\.?(?:\\s+спроса)?"));
                if(amount!=null&&coefficient!=null) break;
            }
            if(amount==null) continue;
            String normalizedTime=two(time.group(1))+":"+time.group(2);
            String occurrenceKey=String.valueOf(slotId)+"\n"+normalizedTime;
            int occurrence=occurrences.containsKey(occurrenceKey)?occurrences.get(occurrenceKey)+1:1;
            occurrences.put(occurrenceKey,occurrence);
            CandidateBuilder candidate=new CandidateBuilder("ORDER_LIST_ROW",amountDistance==0?0.94f:0.84f);
            candidate.add("order_time","time",normalizedTime);
            addMoney(candidate,"amount_kopecks",amount);
            addDecimal(candidate,"demand_coefficient",coefficient);
            addText(candidate,"slot_id",slotId);
            candidate.add("occurrence","integer",String.valueOf(occurrence));
            addIfPresent(out,candidate);
        }
    }

    private static int countTimedMoneyRows(String[] lines) {
        int count=0;
        for(int i=0;i<lines.length;i++) {
            if(i==0&&countClockTokens(lines[i])>=2) continue;
            Matcher time=TIME_PREFIX.matcher(lines[i]);
            if(!time.matches()||time.group(3).trim().matches("^[-–—].*")) continue;
            Long amount=parseRowMoney(time.group(3));
            for(int j=i+1;amount==null&&j<lines.length&&j<=i+3;j++) {
                if(TIME_PREFIX.matcher(lines[j]).matches()||isSectionBoundary(lines[j])) break;
                amount=parseRowMoney(lines[j]);
            }
            if(amount!=null) count++;
        }
        return count;
    }

    private static int countClockTokens(String line) {
        Matcher matcher=Pattern.compile("(?<!\\d)(?:[01]?\\d|2[0-3])[:.]([0-5]\\d)(?!\\d)").matcher(line==null?"":line);
        int count=0;
        while(matcher.find()) count++;
        return count;
    }

    private static void addIncomeSummary(String[] lines,List<Candidate> out) {
        CandidateBuilder candidate=new CandidateBuilder("INCOME_SUMMARY",0.80f);
        String periods=periodsSeen(lines);
        addText(candidate,"period_tabs_seen",periods);

        Long total=null;
        Pattern rewardLabel=Pattern.compile("вознаграждение|earnings?",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        for(String line:lines) {
            Matcher reward=rewardLabel.matcher(line);
            boolean hasReward=reward.find();
            String beforeReward=hasReward?line.substring(0,reward.start()):line;
            total=parseCurrencyMoney(beforeReward);
            if(total==null&&!hasReward) total=parseCurrencyMoney(line);
            if(total!=null||hasReward) break;
        }
        addMoney(candidate,"total_kopecks",total);
        addMoney(candidate,"reward_kopecks",parseLabeledMoney(valueAfterAnywhere(lines,"вознаграждение|earnings?")));
        addMoney(candidate,"partner_commission_kopecks",parseLabeledMoney(valueAfterAnywhere(lines,"комиссия\\s+партн(?:е|ё)ра|partner\\s+commission")));
        addMoney(candidate,"tax_kopecks",parseLabeledMoney(valueAfterAnywhere(lines,"налог|tax")));
        addIfPresent(out,candidate);
    }

    private static void addIncomeRows(String[] lines,List<Candidate> out) {
        for(int i=0;i<lines.length;i++) {
            Matcher time=TIME_PREFIX.matcher(lines[i]);
            if(!time.matches()) continue;
            if(time.group(3).trim().matches("^[-–—].*")) continue;
            // Strip the clock before money parsing for the same HH:MM/thousands ambiguity.
            Long amount=parseRowMoney(time.group(3));
            for(int j=i+1;j<lines.length&&j<=i+3;j++) {
                if(TIME_PREFIX.matcher(lines[j]).matches()) break;
                if(amount==null) amount=parseRowMoney(lines[j]);
                if(amount!=null) break;
            }
            if(amount==null) continue;
            CandidateBuilder candidate=new CandidateBuilder("INCOME_LINE",0.74f);
            candidate.add("entry_time","time",two(time.group(1))+":"+time.group(2));
            addMoney(candidate,"amount_kopecks",amount);
            addIfPresent(out,candidate);
        }
    }

    private static String[] lines(String text) {
        if(text==null) return new String[0];
        String[] raw=Normalizer.normalize(text,Normalizer.Form.NFKC).replace('\r','\n').split("\\n");
        List<String> result=new ArrayList<>();
        for(String line:raw) {
            String clean=line.replaceAll("[\\t ]+"," ").trim();
            if(!clean.isEmpty()) result.add(clean);
        }
        return result.toArray(new String[result.size()]);
    }

    private static String valueAfter(String[] lines,String labelRegex) {
        Pattern label=Pattern.compile("^\\s*(?:"+labelRegex+")\\s*[:：]?\\s*(.*?)\\s*$",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        for(int i=0;i<lines.length;i++) {
            Matcher matcher=label.matcher(lines[i]);
            if(!matcher.matches()) continue;
            String value=matcher.group(1).trim();
            if(!value.isEmpty()) return value;
            if(i+1<lines.length) return lines[i+1].trim();
        }
        return null;
    }

    private static String valueAfterAnywhere(String[] lines,String labelRegex) {
        Pattern label=Pattern.compile("(?:^|\\s)(?:"+labelRegex+")\\s*[:：]?\\s*(.*?)\\s*$",
            Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        for(int i=0;i<lines.length;i++) {
            Matcher matcher=label.matcher(lines[i]);
            if(!matcher.find()) continue;
            String value=matcher.group(1).trim();
            if(!value.isEmpty()) return value;
            if(i+1<lines.length) return lines[i+1].trim();
        }
        return null;
    }

    private static String valueOnSameLine(String[] lines,String labelRegex) {
        Pattern label=Pattern.compile("(?:^|\\s)(?:"+labelRegex+")\\s*[:：]?\\s*(.*?)\\s*$",
            Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        for(String line:lines) {
            Matcher matcher=label.matcher(line);
            if(matcher.find()) {
                String value=matcher.group(1).trim();
                if(!value.isEmpty()) return value;
            }
        }
        return null;
    }

    private static String valueAfterInline(String line,String labelRegex) {
        Matcher matcher=Pattern.compile("^\\s*(?:"+labelRegex+")\\s*[:：]?\\s*(.*?)\\s*$",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE).matcher(line);
        return matcher.matches()?matcher.group(1).trim():null;
    }

    private static boolean containsLine(String[] lines,String needle) {
        String normalizedNeedle=normalize(needle);
        for(String line:lines) if(normalize(line).contains(normalizedNeedle)) return true;
        return false;
    }

    private static boolean isSectionBoundary(String line) {
        String value=normalize(line);
        return value.equals("итого")||value.equals("детали")||value.equals("статус")
            ||value.startsWith("номер заказа")||value.startsWith("начало")||value.startsWith("завершение")
            ||value.startsWith("тип слота")||value.startsWith("слот ");
    }

    private static String slotId(String[] lines) {
        for(int i=0;i<lines.length;i++) {
            if(!normalize(lines[i]).matches("^слот(?:\\s.*)?$")) continue;
            if(i+1<lines.length&&lines[i+1].matches("\\s*\\d{6,12}\\s*")) return lines[i+1].trim();
            Matcher sameLine=Pattern.compile("(?<!\\d)(\\d{6,12})(?!\\d)").matcher(lines[i]);
            if(sameLine.find()) return sameLine.group(1);
        }
        int header=slotHeaderIndex(lines);
        if(header>=0&&header+1<lines.length&&lines[header+1].matches("\\s*\\d{6,12}\\s*"))
            return lines[header+1].trim();
        return null;
    }

    private static int slotHeaderIndex(String[] lines) {
        for(int i=0;i+1<lines.length;i++)
            if(lines[i+1].matches("\\s*\\d{6,12}\\s*")
                    &&(parseLabeledMoney(lines[i])!=null||slotTitleAmount(lines[i])!=null)) return i;
        return -1;
    }

    private static String slotTitleAmount(String line) {
        if(line==null) return null;
        Matcher title=Pattern.compile("(?:^|\\s)слот\\s*[:：]\\s*(.+)$",
            Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE).matcher(line);
        return title.find()?title.group(1).trim():null;
    }

    private static boolean hasStandaloneNumericId(String[] lines) {
        for(String line:lines) if(line.matches("\\s*\\d{6,12}\\s*")) return true;
        return false;
    }

    private static String parseSlotOrderCount(String[] lines) {
        Pattern count=Pattern.compile("(?<!\\d)(\\d{1,4})\\s+заказ(?:а|ов)?(?![\\p{L}])",
            Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        for(String line:lines) {
            Matcher matcher=count.matcher(line);
            if(matcher.find()) return matcher.group(1);
        }
        // When the order word is unreadable, the slot summary still places the
        // count before its distance (for example "33 3aka3a + 34,43 KM").
        Pattern distance=Pattern.compile("(?<!\\d)\\d{1,4}(?:[.,]\\d{1,2})?\\s*(?:км|km)(?![\\p{L}])",
            Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        Pattern leadingCount=Pattern.compile("^\\s*(\\d{1,4})\\s+");
        for(String line:lines) if(distance.matcher(line).find()) {
            Matcher first=leadingCount.matcher(line);
            if(first.find()) return first.group(1);
        }
        return null;
    }

    private static String parseDistanceKm(String[] lines) {
        Pattern distance=Pattern.compile("(?<!\\d)(\\d{1,4}(?:[.,]\\d{1,2})?)\\s*(?:км|km)(?![\\p{L}])",
            Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
        for(String line:lines) {
            Matcher matcher=distance.matcher(line);
            if(matcher.find()) return matcher.group(1).replace(',','.');
        }
        return null;
    }

    private static String extractOrderId(String value) {
        if(value==null) return null;
        Matcher matcher=Pattern.compile("(?<!\\d)(\\d{6,}(?:[-–]\\d{4,})?)(?!\\d)").matcher(value);
        return matcher.find()?matcher.group(1).replace('–','-'):null;
    }

    private static String normalizeStatus(String value) {
        if(value==null) return null;
        String normalized=normalize(value);
        if(normalized.contains("заверш")||normalized.contains("выполн")||normalized.contains("completed")) return "COMPLETED";
        if(normalized.contains("отмен")||normalized.contains("cancel")) return "CANCELLED";
        if(normalized.contains("ожида")||normalized.contains("пути")||normalized.contains("progress")) return "IN_PROGRESS";
        return "UNKNOWN";
    }

    private static String normalizeSlotType(String value) {
        if(value==null) return null;
        String normalized=normalize(value);
        if(normalized.contains("планов")||normalized.contains("planned")) return "PLANNED";
        if(normalized.contains("свобод")||normalized.contains("free")) return "FREE";
        return "OTHER";
    }

    private static Long parseLabeledMoney(String value) {
        if(value==null) return null;
        Long withCurrency=parseCurrencyMoney(value);
        if(withCurrency!=null) return withCurrency;
        Matcher bare=BARE_AMOUNT.matcher(value);
        if(bare.matches()) return toKopecks(bare.group(1));
        Matcher ocrCurrency=BARE_AMOUNT_WITH_OCR_CURRENCY.matcher(value);
        return ocrCurrency.matches()?toKopecks(ocrCurrency.group(1)):null;
    }

    private static Long parseRowMoney(String value) {
        return parseLabeledMoney(value);
    }

    private static Long parseCurrencyMoney(String value) {
        if(value==null) return null;
        Matcher matcher=CURRENCY_AMOUNT.matcher(value);
        return matcher.find()?toKopecks(matcher.group(1)):null;
    }

    private static Long toKopecks(String amount) {
        try {
            String normalized=amount.replace(" ","").replace("\u00a0","").replace("\u202f","")
                .replace("−","-").replace("–","-").replace("—","-").replace(',','.');
            return new BigDecimal(normalized).setScale(2,RoundingMode.UNNECESSARY).movePointRight(2).longValueExact();
        } catch(Exception ignored) { return null; }
    }

    private static String parseDecimal(String value) {
        if(value==null) return null;
        Matcher matcher=DECIMAL.matcher(value.replace(',','.'));
        return matcher.find()?matcher.group(1):null;
    }

    private static String parseDateTime(String value) {
        if(value==null) return null;
        Matcher ymd=DATE_TIME.matcher(value);
        if(ymd.find()) return ymd.group(1)+"-"+two(ymd.group(2))+"-"+two(ymd.group(3))+"T"+two(ymd.group(4))+":"+ymd.group(5);
        Matcher dmy=DAY_FIRST_DATE_TIME.matcher(value);
        if(dmy.find()) return dmy.group(3)+"-"+two(dmy.group(2))+"-"+two(dmy.group(1))+"T"+two(dmy.group(4))+":"+dmy.group(5);
        return null;
    }

    private static String periodsSeen(String[] lines) {
        String all=normalize(join(lines));
        List<String> found=new ArrayList<>();
        if(containsAny(all,"день","day")) found.add("day");
        if(containsAny(all,"неделя","week")) found.add("week");
        if(containsAny(all,"месяц","month")) found.add("month");
        if(found.isEmpty()) return null;
        StringBuilder value=new StringBuilder();
        for(String item:found) { if(value.length()>0)value.append('|'); value.append(item); }
        return value.toString();
    }

    private static String join(String[] lines) {
        StringBuilder text=new StringBuilder();
        for(String line:lines) { if(text.length()>0) text.append(' '); text.append(line); }
        return text.toString();
    }

    private static void addMoney(CandidateBuilder candidate,String name,Long value) {
        if(value!=null) candidate.add(name,"integer",String.valueOf(value));
    }
    private static int parseInt(String value) {
        try { return Integer.parseInt(value); } catch(Exception invalid) { return 0; }
    }
    private static void addInteger(CandidateBuilder candidate,String name,String value) {
        if(value!=null) candidate.add(name,"integer",value);
    }
    private static void addDecimal(CandidateBuilder candidate,String name,String value) {
        if(value!=null) candidate.add(name,"decimal",value);
    }
    private static void addText(CandidateBuilder candidate,String name,String value) {
        if(value!=null&&!value.trim().isEmpty()) candidate.add(name,"text",value.trim());
    }
    private static void addDateTime(CandidateBuilder candidate,String name,String value) {
        if(value!=null) candidate.add(name,"datetime",value);
    }
    private static void addIfPresent(List<Candidate> out,CandidateBuilder candidate) {
        if(candidate.fields.isEmpty()) return;
        Candidate built=candidate.build();
        for(Candidate prior:out) if(prior.stableKey().equals(built.stableKey())) return;
        out.add(built);
    }

    private static String two(String value) { return value.length()==1?"0"+value:value; }

    private static String normalize(String value) {
        if(value==null) return "";
        return Normalizer.normalize(value,Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replace('ё','е')
            .replaceAll("[^\\p{L}\\p{N}]+"," ").trim();
    }

    private static boolean containsAny(String text,String... needles) {
        for(String needle:needles) if(text.contains(needle)) return true;
        return false;
    }

    private static void appendQuoted(StringBuilder out,String value) {
        out.append('"');
        for(int i=0;i<value.length();i++) {
            char c=value.charAt(i);
            if(c=='"'||c=='\\') out.append('\\').append(c);
            else if(c=='\n') out.append("\\n");
            else if(c=='\r') out.append("\\r");
            else if(c=='\t') out.append("\\t");
            else if(c<0x20) out.append(String.format(Locale.ROOT,"\\u%04x",(int)c));
            else out.append(c);
        }
        out.append('"');
    }

    private static final class CandidateBuilder {
        final String type;
        final float score;
        final List<Field> fields=new ArrayList<>();
        CandidateBuilder(String type,float score) { this.type=type; this.score=score; }
        void add(String name,String valueType,String value) { fields.add(new Field(name,valueType,value)); }
        Candidate build() { return new Candidate(type,score,fields); }
    }
}
