package ru.courier.finance;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;

/** Copies the picked video and hashes exactly the bytes written, without reopening the queued file. */
final class VideoQueueCopy {
    private VideoQueueCopy() { }

    static String copyAndHash(InputStream input,OutputStream output,long maxBytes)
            throws IOException,NoSuchAlgorithmException {
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        byte[] buffer=new byte[64*1024];
        long total=0;
        int count;
        while((count=input.read(buffer))!=-1) {
            total+=count;
            if(total>maxBytes) throw new IllegalArgumentException("Видео больше 2 ГБ");
            output.write(buffer,0,count);
            digest.update(buffer,0,count);
        }
        StringBuilder hash=new StringBuilder(64);
        for(byte value:digest.digest()) hash.append(String.format(Locale.ROOT,"%02x",value&0xff));
        return hash.toString();
    }
}
