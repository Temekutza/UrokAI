package ru.gorkycode.education;

import android.content.Context;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;

public final class HomeworkRepository {
    public static final String[] GRADES = {"5А", "6В", "7А", "8Г", "9Б", "10А", "11А"};
    public static final String STUDENT = "Козлов Тимофей Маркович";

    private static final List<Homework> ITEMS = seed();

    private HomeworkRepository() {
    }

    public static List<Homework> items() {
        return ITEMS;
    }

    public static String formatGrade(String code) {
        if (code.length() < 2) return code;
        return code.substring(0, code.length() - 1) + " «" + code.substring(code.length() - 1) + "»";
    }

    public static String initials(String name) {
        String[] parts = name.trim().split("\\s+");
        String first = parts.length > 0 && !parts[0].isEmpty() ? parts[0].substring(0, 1) : "";
        String second = parts.length > 1 && !parts[1].isEmpty() ? parts[1].substring(0, 1) : "";
        return (first + second).toUpperCase(Locale.forLanguageTag("ru"));
    }

    public static String formatWhen(Context context, long millis) {
        Calendar now = Calendar.getInstance();
        Calendar then = Calendar.getInstance();
        then.setTimeInMillis(millis);
        Locale locale = Locale.forLanguageTag("ru");
        String time = new SimpleDateFormat("HH:mm", locale).format(then.getTime());
        if (sameDay(now, then)) return context.getString(R.string.time_today, time);
        Calendar yesterday = Calendar.getInstance();
        yesterday.add(Calendar.DATE, -1);
        if (sameDay(yesterday, then)) return context.getString(R.string.time_yesterday, time);
        String day = new SimpleDateFormat("d MMM", locale).format(then.getTime());
        return day + ", " + time;
    }

    private static boolean sameDay(Calendar left, Calendar right) {
        return left.get(Calendar.YEAR) == right.get(Calendar.YEAR)
                && left.get(Calendar.DAY_OF_YEAR) == right.get(Calendar.DAY_OF_YEAR);
    }

    private static long stamp(int dayOffset, int hour, int minute) {
        Calendar calendar = Calendar.getInstance();
        calendar.add(Calendar.DATE, dayOffset);
        calendar.set(Calendar.HOUR_OF_DAY, hour);
        calendar.set(Calendar.MINUTE, minute);
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);
        return calendar.getTimeInMillis();
    }

    private static Homework item(
            String id,
            String name,
            String topic,
            String number,
            HomeworkStatus status,
            Integer score,
            String grade,
            int dayOffset,
            int hour,
            int minute
    ) {
        return new Homework(id, name, topic, number, status, score, grade, stamp(dayOffset, hour, minute));
    }

    /** Статический шаблон списка. Потом заменится данными с бэка. */
    private static List<Homework> seed() {
        List<Homework> list = new ArrayList<>();
        list.add(item("hw-1", STUDENT, "Квадратные уравнения", "14", HomeworkStatus.NEW, null, "8Г", 0, 10, 12));
        list.add(item("hw-2", STUDENT, "Теорема Пифагора", "9", HomeworkStatus.AI, null, "8Г", 0, 9, 4));
        list.add(item("hw-3", STUDENT, "Проценты и доли", "6", HomeworkStatus.WAITING, null, "8Г", 0, 8, 21));
        list.add(item("hw-4", STUDENT, "Скан тетради: дроби", "11", HomeworkStatus.UNREADABLE, null, "8Г", -1, 19, 40));
        list.add(item("hw-5", STUDENT, "Олимпиадная задача", "3", HomeworkStatus.UNSURE, null, "8Г", -1, 16, 15));
        list.add(item("hw-6", STUDENT, "Системы уравнений", "8", HomeworkStatus.CHECKED, 4, "8Г", -2, 13, 5));
        list.add(item("hw-7", STUDENT, "Признаки делимости", "2", HomeworkStatus.RETURNED, 5, "8Г", -3, 11, 30));
        list.add(item("hw-8", STUDENT, "Площадь фигур", "7", HomeworkStatus.RETURNED, 3, "8Г", -4, 18, 45));

        list.add(item("hw-9", "Смирнова Дарья Олеговна", "Обыкновенные дроби", "4", HomeworkStatus.WAITING, null, "8Г", 0, 11, 18));
        list.add(item("hw-10", "Волков Артём Игоревич", "Степени с натуральным показателем", "12", HomeworkStatus.AI, null, "8Г", 0, 9, 47));
        list.add(item("hw-11", "Белова Кира Андреевна", "Координатная плоскость", "5", HomeworkStatus.RETURNED, 4, "8Г", -1, 14, 22));
        list.add(item("hw-12", "Морозов Никита Павлович", "Текстовые задачи", "10", HomeworkStatus.UNREADABLE, null, "8Г", -1, 8, 5));
        list.add(item("hw-13", "Егорова Софья Денисовна", "Модуль числа", "1", HomeworkStatus.UNSURE, null, "8Г", -2, 17, 50));
        list.add(item("hw-14", "Лебедев Глеб Сергеевич", "Пропорции", "13", HomeworkStatus.CHECKED, 5, "8Г", -2, 12, 10));

        list.add(item("hw-15", "Орлов Павел Андреевич", "Таблица умножения", "2", HomeworkStatus.NEW, null, "5А", 0, 8, 15));
        list.add(item("hw-16", "Фролова Алиса Ильинична", "Умножение дробей", "6", HomeworkStatus.AI, null, "6В", -1, 15, 35));
        list.add(item("hw-17", "Соколова Анна Игоревна", "Дроби и доли", "4", HomeworkStatus.RETURNED, 4, "7А", -1, 18, 20));
        list.add(item("hw-18", "Кузнецова Мария Олеговна", "Проценты", "3", HomeworkStatus.WAITING, null, "9Б", -1, 16, 40));
        list.add(item("hw-19", "Петров Илья Сергеевич", "Линейные уравнения", "7", HomeworkStatus.CHECKED, 3, "10А", 0, 11, 5));
        list.add(item("hw-20", "Новикова Елена Викторовна", "Производная функции", "9", HomeworkStatus.UNSURE, null, "11А", -2, 12, 10));
        return list;
    }
}
