package ru.courier.finance;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HexFormat;
import org.junit.Test;
import static org.junit.Assert.*;

public final class VideoQueueCopyTest {
    @Test public void copiedBytesAndHashMatchAcrossMultipleChunks() throws Exception {
        byte[] source=new byte[128*1024+17];
        new java.util.Random(37).nextBytes(source);
        ByteArrayOutputStream output=new ByteArrayOutputStream();

        String hash=VideoQueueCopy.copyAndHash(new ByteArrayInputStream(source),output,source.length);

        assertArrayEquals(source,output.toByteArray());
        assertEquals(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(source)),hash);
    }

    @Test public void matchesKnownDigestAtExactLimit() throws Exception {
        byte[] source="abc".getBytes(StandardCharsets.UTF_8);
        ByteArrayOutputStream output=new ByteArrayOutputStream();
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            VideoQueueCopy.copyAndHash(new ByteArrayInputStream(source),output,3));
        assertArrayEquals(source,output.toByteArray());
    }

    @Test public void rejectsAnOversizeStreamBeforeWritingPastTheLimit() {
        int limit=64*1024;
        byte[] source=new byte[limit+1];
        Arrays.fill(source,(byte)7);
        ByteArrayOutputStream output=new ByteArrayOutputStream();

        assertThrows(IllegalArgumentException.class,()->VideoQueueCopy.copyAndHash(
            new ByteArrayInputStream(source),output,limit));
        assertArrayEquals(Arrays.copyOf(source,limit),output.toByteArray());
    }
}
