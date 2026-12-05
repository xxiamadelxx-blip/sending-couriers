package ru.courier.finance;

import java.util.HashSet;
import java.util.Set;

/** Worker-thread state: one confirmation for each complete, durably saved order. */
final class LiveCaptureAck {
    private final Set<String> acknowledged = new HashSet<>();

    boolean pending(String order) {
        return order != null && !order.isEmpty() && !acknowledged.contains(order);
    }

    boolean confirm(String order, boolean verifiedWrite) {
        return verifiedWrite && pending(order) && acknowledged.add(order);
    }
}
