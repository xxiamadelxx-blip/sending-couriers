import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.File;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import javax.imageio.ImageIO;

/** CI-only pixel fixture. It is explicitly synthetic and is not a Yandex Pro capture. */
public final class M4FixtureRenderer {
    private static final int ORDER_COUNT=33;
    private static final int ROW_TOP=380;
    private static final int ROW_SPACING=34;
    private static final DateTimeFormatter FIXTURE_DATE=DateTimeFormatter.ofPattern("uuuu.MM.dd",Locale.ROOT);

    public static void main(String[] args) throws Exception {
        if(args.length<3||args.length>5) throw new IllegalArgumentException("expected PNG, date, slot ID, and optional timing and scale fixture directories");
        LocalDate date=LocalDate.parse(args[1],FIXTURE_DATE);
        String slotId=args[2];
        if(!slotId.matches("[0-9]{9}")) throw new IllegalArgumentException("fixture slot ID must be nine digits");
        BufferedImage image=new BufferedImage(720,1608,BufferedImage.TYPE_INT_RGB);
        Graphics2D g=image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING,RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setColor(new Color(18,24,29));g.fillRect(0,0,image.getWidth(),image.getHeight());
        g.setColor(Color.WHITE);g.setFont(new Font("DejaVu Sans",Font.BOLD,42));g.drawString("Яндекс Про",44,118);
        g.setFont(new Font("DejaVu Sans",Font.BOLD,34));g.drawString("Слот: 3300,00 ₽",44,205);
        g.setFont(new Font("DejaVu Sans",Font.PLAIN,28));g.drawString(slotId,44,247);
        g.setFont(new Font("DejaVu Sans",Font.PLAIN,26));g.drawString("33 заказа · 0 км",44,286);
        g.setColor(new Color(255,125,80));g.setFont(new Font("DejaVu Sans",Font.BOLD,36));g.drawString("Заказы",44,329);
        g.setColor(Color.WHITE);g.setFont(new Font("DejaVu Sans",Font.BOLD,27));
        for(int i=0;i<ORDER_COUNT;i++) {
            int minute=i<19?i+1:i==19?19:i;
            String time=String.format(Locale.ROOT,"12:%02d",minute);
            int y=ROW_TOP+i*ROW_SPACING;
            g.drawString(time,44,y);
            g.setFont(new Font("DejaVu Sans",Font.PLAIN,27));g.drawString("100,00 ₽",460,y);
            g.setFont(new Font("DejaVu Sans",Font.BOLD,27));
        }
        g.setColor(Color.WHITE);g.setFont(new Font("DejaVu Sans",Font.PLAIN,26));
        g.drawString("Тип слота: Плановый",44,1506);
        g.drawString("Начало "+date.format(FIXTURE_DATE)+" 12:00",44,1540);
        g.drawString("Завершение "+date.format(FIXTURE_DATE)+" 13:00",44,1574);
        g.dispose();
        save(image,new File(args[0]));
        if(args.length>=4) writeTimingFixture(new File(args[3]));
        if(args.length==5) writeScaleFixture(new File(args[4]));
    }
    /** Independent generated card/list sequence; no recordings or order IDs from a real account. */
    private static void writeTimingFixture(File output) throws Exception {
        if(!output.isDirectory()&&!output.mkdirs()) throw new IllegalStateException("Cannot create timing fixture directory");
        BufferedImage list=new BufferedImage(720,1608,BufferedImage.TYPE_INT_RGB);
        Graphics2D g=fixtureCanvas(list,false);
        g.drawString("Яндекс Про",45,105);
        g.drawString("Слот: 200,00 ₽",45,190);
        g.drawString("441234567",45,240);
        g.drawString("2 заказа · 2 км",45,290);
        g.drawString("Заказы",45,350);
        g.drawString("11:20",45,410); g.drawString("100,00 ₽",460,410);
        g.drawString("11:40",45,465); g.drawString("100,00 ₽",460,465);
        g.drawString("Начало 2026.01.17 07:30",45,620);
        g.drawString("Завершение 2026.01.17 22:00",45,675);
        g.dispose();
        save(list,new File(output,"time-01.png"));
        save(timingCard(false,"260117-1111111","10:55","11:20","100,00","2026.01.17"),new File(output,"time-02.png"));
        save(list,new File(output,"time-03.png"));
        save(timingCard(true,"260117-3333333","11:25","11:40","99,00","2026.01.17"),new File(output,"time-04.png"));
    }

    /** Twenty-eight entirely generated orders at normal phone-video resolution. */
    private static void writeScaleFixture(File output) throws Exception {
        if(!output.isDirectory()&&!output.mkdirs()) throw new IllegalStateException("Cannot create scale fixture directory");
        BufferedImage list=new BufferedImage(720,1608,BufferedImage.TYPE_INT_RGB);
        Graphics2D g=fixtureCanvas(list,true);
        g.drawString("Яндекс Про",45,105);
        g.drawString("Слот: 2800,00 ₽",45,190);
        g.drawString("441234568",45,240);
        g.drawString("28 заказов · 2 км",45,290);
        g.drawString("Заказы",45,342);
        for(int i=0;i<28;i++) {
            LocalTime end=LocalTime.of(12,0).plusMinutes(3L*i);
            int y=385+i*36;
            g.drawString(end.toString(),45,y);
            g.drawString("100,00 ₽",460,y);
            String id=String.format(Locale.ROOT,"260119-%07d",6200000+31*i);
            save(timingCard(i%2!=0,id,end.minusMinutes(2).toString(),end.toString(),"100,00",
                "2026.01.19"),new File(output,String.format(Locale.ROOT,"scale-%02d.png",i+2)));
        }
        g.drawString("Начало 2026.01.19 07:30",45,1510);
        g.drawString("Завершение 2026.01.19 22:00",45,1560);
        g.dispose();
        save(list,new File(output,"scale-01.png"));
        save(list,new File(output,"scale-30.png"));
    }

    private static BufferedImage timingCard(boolean dark,String id,String start,String end,String money,String date) {
        BufferedImage image=new BufferedImage(720,1608,BufferedImage.TYPE_INT_RGB);
        Graphics2D g=fixtureCanvas(image,dark);
        g.drawString("Заказ",45,105);
        g.drawString("Итого "+money+" ₽",45,390);
        g.drawString("Детали",45,535);
        g.drawString("Статус Завершён",45,590);
        g.drawString("Коэффициент спроса 1.0",45,650);
        g.drawString("Номер заказа "+id,45,710);
        g.drawString("Начало "+date+" "+start,45,765);
        g.drawString("Завершение "+date+" "+end,45,820);
        g.dispose();
        return image;
    }

    private static Graphics2D fixtureCanvas(BufferedImage image,boolean dark) {
        Graphics2D g=image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING,RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setColor(dark?new Color(18,24,29):Color.WHITE);
        g.fillRect(0,0,image.getWidth(),image.getHeight());
        g.setColor(dark?Color.WHITE:new Color(18,24,29));
        g.setFont(new Font("DejaVu Sans",Font.BOLD,29));
        return g;
    }

    private static void save(BufferedImage image,File file) throws Exception {
        if(!ImageIO.write(image,"png",file)) throw new IllegalStateException("PNG writer unavailable");
    }
}
