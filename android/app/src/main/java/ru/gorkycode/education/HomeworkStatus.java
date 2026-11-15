package ru.gorkycode.education;

public enum HomeworkStatus {
    WAITING(R.string.status_waiting, R.drawable.bg_status_purple, R.color.purple_ink),
    AI(R.string.status_ai, R.drawable.bg_status_purple, R.color.purple_ink),
    NEW(R.string.status_new, R.drawable.bg_status_gray, R.color.gray_ink),
    CHECKED(R.string.status_checked, R.drawable.bg_status_green, R.color.green),
    UNREADABLE(R.string.status_unreadable, R.drawable.bg_status_red, R.color.red),
    UNSURE(R.string.status_unsure, R.drawable.bg_status_amber, R.color.amber),
    RETURNED(R.string.status_returned, R.drawable.bg_status_green, R.color.green);

    public final int label;
    public final int background;
    public final int color;

    HomeworkStatus(int label, int background, int color) {
        this.label = label;
        this.background = background;
        this.color = color;
    }

    public boolean isClosed() {
        return this == CHECKED || this == RETURNED;
    }
}
