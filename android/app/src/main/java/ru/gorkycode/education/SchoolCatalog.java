package ru.gorkycode.education;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Статический шаблон предметов, классов и журнала. Потом заменится бэком. */
public final class SchoolCatalog {
    public static final class Mark {
        public final String topic;
        public final String number;
        public final Integer score;
        public final String state;

        Mark(String topic, String number, Integer score, String state) {
            this.topic = topic;
            this.number = number;
            this.score = score;
            this.state = state;
        }
    }

    private static final Map<String, String[]> FORMATS = new LinkedHashMap<>();
    private static final Map<String, String[]> LETTERS = new LinkedHashMap<>();
    private static final Map<String, String[]> PEOPLE = new LinkedHashMap<>();
    private static final Map<String, String[]> TOPICS = new LinkedHashMap<>();

    static {
        FORMATS.put("Математика", new String[]{"pdf", "jpg", "jpeg", "png"});
        FORMATS.put("Русский язык", new String[]{"pdf", "doc", "docx"});
        FORMATS.put("Литература", new String[]{"pdf", "doc", "docx"});
        FORMATS.put("Английский язык", new String[]{"pdf", "doc", "docx", "mp3"});
        FORMATS.put("История", new String[]{"pdf", "doc", "docx", "pptx"});
        FORMATS.put("Биология", new String[]{"pdf", "jpg", "jpeg", "png"});
        FORMATS.put("Физика", new String[]{"pdf", "jpg", "jpeg", "png"});
        FORMATS.put("Информатика", new String[]{"pdf", "py", "zip", "txt"});

        LETTERS.put("5", new String[]{"А", "Б"});
        LETTERS.put("6", new String[]{"А", "В"});
        LETTERS.put("7", new String[]{"А", "Б"});
        LETTERS.put("8", new String[]{"А", "Г"});
        LETTERS.put("9", new String[]{"Б", "В"});
        LETTERS.put("10", new String[]{"А"});
        LETTERS.put("11", new String[]{"А", "Б"});

        PEOPLE.put("5А", new String[]{"Орлов Павел Андреевич", "Исаева Мария Львовна"});
        PEOPLE.put("5Б", new String[]{"Кузьмин Егор Витальевич"});
        PEOPLE.put("6А", new String[]{"Попова Вера Семёновна"});
        PEOPLE.put("6В", new String[]{"Фролова Алиса Ильинична"});
        PEOPLE.put("7А", new String[]{"Соколова Анна Игоревна", "Тихонов Илья Борисович"});
        PEOPLE.put("7Б", new String[]{"Григорьев Максим Олегович"});
        PEOPLE.put("8А", new String[]{"Павлова Арина Денисовна"});
        PEOPLE.put("8Г", new String[]{
                HomeworkRepository.STUDENT,
                "Смирнова Дарья Олеговна",
                "Волков Артём Игоревич",
                "Белова Кира Андреевна",
                "Морозов Никита Павлович",
                "Егорова Софья Денисовна",
                "Лебедев Глеб Сергеевич"
        });
        PEOPLE.put("9Б", new String[]{"Кузнецова Мария Олеговна", "Зайцев Олег Романович"});
        PEOPLE.put("9В", new String[]{"Никитина Ольга Петровна"});
        PEOPLE.put("10А", new String[]{"Петров Илья Сергеевич", "Романова Дарья Игоревна"});
        PEOPLE.put("11А", new String[]{"Новикова Елена Викторовна"});
        PEOPLE.put("11Б", new String[]{"Серов Кирилл Антонович"});

        TOPICS.put("Математика", new String[]{"Квадратные уравнения", "Теорема Пифагора", "Проценты и доли", "Системы уравнений", "Площадь фигур", "Признаки делимости"});
        TOPICS.put("Русский язык", new String[]{"Сочинение-рассуждение", "Н и НН", "Сжатое изложение", "Синтаксический разбор"});
        TOPICS.put("Литература", new String[]{"Отзыв о рассказе", "Характеристика героя", "Стихотворение наизусть", "Сравнительный анализ"});
        TOPICS.put("Английский язык", new String[]{"Аудирование Unit 4", "Письмо другу", "Лексика: путешествия", "Диалог в магазине"});
        TOPICS.put("История", new String[]{"Реформы Петра I", "Конспект параграфа", "Карта походов", "Эссе по источнику"});
        TOPICS.put("Биология", new String[]{"Строение клетки", "Фотосинтез", "Лабораторная: лист", "Пищевые цепи"});
        TOPICS.put("Физика", new String[]{"Закон Ома", "Лабораторная: плотность", "График движения", "Силы в природе"});
        TOPICS.put("Информатика", new String[]{"Линейный алгоритм", "Цикл for", "Мини-проект", "Таблица истинности"});
    }

    private SchoolCatalog() {
    }

    public static List<String> subjects() {
        return new ArrayList<>(FORMATS.keySet());
    }

    public static List<String> numbers() {
        return new ArrayList<>(LETTERS.keySet());
    }

    public static List<String> letters(String number) {
        String[] values = LETTERS.get(number);
        return values == null ? new ArrayList<>() : Arrays.asList(values);
    }

    public static List<String> students(String number, String letter) {
        String[] values = PEOPLE.get(number + letter);
        return values == null ? new ArrayList<>() : Arrays.asList(values);
    }

    public static List<String> subjectsFor(String number) {
        int year = Integer.parseInt(number);
        List<String> list = new ArrayList<>();
        for (String subject : FORMATS.keySet()) {
            if (("История".equals(subject) || "Биология".equals(subject)) && year < 7) continue;
            if (("Физика".equals(subject) || "Информатика".equals(subject)) && year < 8) continue;
            list.add(subject);
        }
        return list;
    }

    public static String[] formats(String subject) {
        String[] values = FORMATS.get(subject);
        return values == null ? new String[]{"pdf"} : values;
    }

    public static String formatsLabel(String subject) {
        StringBuilder text = new StringBuilder();
        String[] values = formats(subject);
        for (int i = 0; i < values.length; i++) {
            if (i > 0) text.append(", ");
            text.append(values[i].toUpperCase(Locale.ROOT));
        }
        return text.toString();
    }

    public static boolean allowed(String subject, String fileName) {
        int dot = fileName.lastIndexOf('.');
        String ext = dot < 0 ? "" : fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
        for (String format : formats(subject)) {
            if (format.equals(ext)) return true;
        }
        return false;
    }

    public static String[] demoFiles() {
        return new String[]{
                "тетрадь.pdf",
                "фото_решения.jpg",
                "сочинение.docx",
                "программа.py",
                "архив.zip",
                "презентация.pptx",
                "ответ.mp3",
                "черновик.xml"
        };
    }

    public static List<Mark> journal(String name, String subject) {
        if (HomeworkRepository.STUDENT.equals(name) && "Математика".equals(subject)) {
            return Arrays.asList(
                    new Mark("Квадратные уравнения", "14", null, "Загружена"),
                    new Mark("Теорема Пифагора", "9", null, "Проверяет ИИ"),
                    new Mark("Проценты и доли", "6", null, "Ждёт решения"),
                    new Mark("Системы уравнений", "8", 4, "Проверена"),
                    new Mark("Признаки делимости", "2", 5, "В журнале"),
                    new Mark("Площадь фигур", "7", 3, "В журнале")
            );
        }
        String[] list = TOPICS.containsKey(subject) ? TOPICS.get(subject) : TOPICS.get("Математика");
        List<Mark> rows = new ArrayList<>();
        for (int i = 0; i < list.length; i++) {
            int seed = Math.floorMod((name + "|" + subject + "|" + i).hashCode(), 997);
            boolean graded = seed % 5 != 0;
            rows.add(new Mark(list[i], String.valueOf(i + 1), graded ? 2 + seed % 4 : null, graded ? (seed % 2 == 0 ? "В журнале" : "Проверена") : "Ждёт решения"));
        }
        return rows;
    }
}
