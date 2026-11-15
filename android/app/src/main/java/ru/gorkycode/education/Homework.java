package ru.gorkycode.education;

public class Homework {
    public final String id;
    public String studentName;
    public String topic;
    public String assignmentNumber;
    public HomeworkStatus status;
    public Integer score;
    public String grade;
    public final long submittedAt;

    public Homework(
            String id,
            String studentName,
            String topic,
            String assignmentNumber,
            HomeworkStatus status,
            Integer score,
            String grade,
            long submittedAt
    ) {
        this.id = id;
        this.studentName = studentName;
        this.topic = topic;
        this.assignmentNumber = assignmentNumber;
        this.status = status;
        this.score = score;
        this.grade = grade;
        this.submittedAt = submittedAt;
    }
}
