package ru.gorkycode.education;

import android.app.Dialog;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.AdapterView;
import android.os.Handler;
import android.widget.ArrayAdapter;
import android.os.Looper;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.recyclerview.widget.DividerItemDecoration;
import androidx.recyclerview.widget.LinearLayoutManager;

import android.net.Uri;

import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import ru.gorkycode.education.databinding.ActivityMainBinding;
import ru.gorkycode.education.databinding.DialogAddBinding;
import ru.gorkycode.education.databinding.DialogAssistantBinding;
import ru.gorkycode.education.databinding.DialogStudentWorkBinding;
import ru.gorkycode.education.databinding.ItemJournalRowBinding;
import ru.gorkycode.education.databinding.PageHomeworkBinding;
import ru.gorkycode.education.databinding.PageJournalBinding;
import ru.gorkycode.education.databinding.PageStubBinding;

public class MainActivity extends AppCompatActivity {
    private ActivityMainBinding binding;
    private PageHomeworkBinding homework;
    private HomeworkAdapter adapter;
    private boolean reviewTab;
    private boolean newestFirst = true;
    private boolean student;
    private byte[] pendingExport;
    private ActivityResultLauncher<String> saveCsv;
    private ActivityResultLauncher<String> saveXlsx;

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        saveCsv = registerForActivityResult(new ActivityResultContracts.CreateDocument("text/csv"), this::writePending);
        saveXlsx = registerForActivityResult(
                new ActivityResultContracts.CreateDocument("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
                this::writePending
        );
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        binding = ActivityMainBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());
        padForSystemBars(binding.getRoot());
        binding.bottomNav.setItemActiveIndicatorEnabled(false);
        binding.enterTeacher.setOnClickListener(v -> enterTeacher());
        binding.enterStudent.setOnClickListener(v -> enterStudent());
        binding.switchRole.setOnClickListener(v -> binding.roleGate.setVisibility(View.VISIBLE));
    }

    private void bindTeacherNav() {
        binding.bottomNav.setOnItemSelectedListener(item -> {
            int id = item.getItemId();
            if (id == R.id.nav_topics) {
                showStub(R.string.stub_topics_title, R.string.stub_topics_text);
            } else if (id == R.id.nav_students) {
                showJournal(false);
            } else {
                showHomework();
            }
            return true;
        });
    }

    private void enterTeacher() {
        student = false;
        reviewTab = false;
        binding.roleGate.setVisibility(View.GONE);
        binding.profileName.setText(R.string.teacher_name);
        binding.profileRole.setText(R.string.teacher_role);
        binding.profileClasses.setText(R.string.teacher_classes);
        binding.bottomNav.getMenu().clear();
        binding.bottomNav.inflateMenu(R.menu.bottom_nav);
        binding.bottomNav.setItemActiveIndicatorEnabled(false);
        bindTeacherNav();
        if (homework != null) {
            homework.pageTitle.setText(R.string.homework_title);
            homework.pageSubtitle.setText(R.string.homework_subject);
            homework.sparkButton.setVisibility(View.VISIBLE);
            homework.gradeSpinner.setVisibility(View.VISIBLE);
            homework.search.setHint(R.string.homework_search);
        }
        if (adapter != null) adapter.setShowStudent(true);
        binding.bottomNav.setSelectedItemId(R.id.nav_homework);
    }

    private void enterStudent() {
        student = true;
        reviewTab = false;
        binding.roleGate.setVisibility(View.GONE);
        binding.profileName.setText(R.string.student_name);
        binding.profileRole.setText(R.string.student_role);
        binding.profileClasses.setText(R.string.student_class);
        binding.bottomNav.getMenu().clear();
        binding.bottomNav.inflateMenu(R.menu.bottom_nav_student);
        binding.bottomNav.setItemActiveIndicatorEnabled(false);
        binding.bottomNav.setOnItemSelectedListener(item -> {
            if (item.getItemId() == R.id.nav_journal) {
                showJournal(true);
                return true;
            }
            reviewTab = false;
            showHomework();
            if (homework != null) {
                homework.pageTitle.setText(R.string.student_works);
                homework.pageSubtitle.setText(R.string.student_class);
                homework.sparkButton.setVisibility(View.GONE);
                homework.gradeSpinner.setVisibility(View.GONE);
                homework.search.setHint(R.string.student_search);
            }
            return true;
        });
        showHomework();
        homework.sparkButton.setVisibility(View.GONE);
        homework.pageSubtitle.setText(R.string.student_class);
        homework.gradeSpinner.setVisibility(View.GONE);
        homework.search.setHint(R.string.student_search);
        adapter.setShowStudent(false);
        binding.bottomNav.setSelectedItemId(R.id.nav_works);
    }

    private void showStub(int title, int text) {
        PageStubBinding stub = PageStubBinding.inflate(getLayoutInflater(), binding.content, false);
        stub.stubTitle.setText(title);
        stub.stubText.setText(text);
        binding.content.removeAllViews();
        binding.content.addView(stub.getRoot());
    }

    private void showHomework() {
        if (homework == null) {
            homework = PageHomeworkBinding.inflate(getLayoutInflater(), binding.content, false);
            setupHomework();
        }
        binding.content.removeAllViews();
        binding.content.addView(homework.getRoot());
        refresh();
    }

    private void setupHomework() {
        homework.statTotal.statLabel.setText(R.string.homework_total);
        homework.statTotal.statIcon.setImageResource(R.drawable.ic_doc);
        homework.statReview.statLabel.setText(R.string.homework_to_review);
        homework.statReview.statIcon.setImageResource(R.drawable.ic_spark);
        homework.statChecked.statLabel.setText(R.string.homework_checked);
        homework.statChecked.statIcon.setImageResource(R.drawable.ic_check);

        adapter = new HomeworkAdapter(item -> {
            if (student) showStudentWork(item);
            else showAssistant(item);
        });
        homework.list.setLayoutManager(new LinearLayoutManager(this));
        homework.list.setAdapter(adapter);
        DividerItemDecoration divider = new DividerItemDecoration(this, DividerItemDecoration.VERTICAL);
        if (getDrawable(R.drawable.divider) != null) {
            divider.setDrawable(getDrawable(R.drawable.divider));
        }
        homework.list.addItemDecoration(divider);

        List<String> gradeLabels = new ArrayList<>();
        gradeLabels.add(getString(R.string.homework_all_grades));
        for (String grade : HomeworkRepository.GRADES) gradeLabels.add(HomeworkRepository.formatGrade(grade));
        homework.gradeSpinner.setAdapter(spinnerAdapter(gradeLabels));
        int defaultGrade = 1;
        for (int i = 0; i < HomeworkRepository.GRADES.length; i++) {
            if ("8Г".equals(HomeworkRepository.GRADES[i])) defaultGrade = i + 1;
        }
        homework.gradeSpinner.setSelection(defaultGrade);

        List<String> statusLabels = new ArrayList<>();
        statusLabels.add(getString(R.string.homework_all_statuses));
        for (HomeworkStatus status : HomeworkStatus.values()) statusLabels.add(getString(status.label));
        homework.statusSpinner.setAdapter(spinnerAdapter(statusLabels));

        AdapterView.OnItemSelectedListener filterListener = new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                refresh();
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
                refresh();
            }
        };
        homework.gradeSpinner.setOnItemSelectedListener(filterListener);
        homework.statusSpinner.setOnItemSelectedListener(filterListener);
        homework.search.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
            }

            @Override
            public void afterTextChanged(Editable s) {
                refresh();
            }
        });
        homework.tabAll.setOnClickListener(v -> {
            reviewTab = false;
            refresh();
        });
        homework.tabReview.setOnClickListener(v -> {
            reviewTab = true;
            refresh();
        });
        homework.sortButton.setOnClickListener(v -> {
            newestFirst = !newestFirst;
            homework.sortButton.setText(newestFirst ? R.string.homework_sort_new : R.string.homework_sort_old);
            refresh();
        });
        homework.addButton.setOnClickListener(v -> {
            if (student) submitStudentWork();
            else showUpload();
        });
        homework.sparkButton.setOnClickListener(v -> showAssistant(null));
    }

    private ArrayAdapter<String> spinnerAdapter(List<String> labels) {
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        return adapter;
    }

    private void refresh() {
        if (homework == null) return;
        String query = homework.search.getText().toString().trim().toLowerCase(Locale.forLanguageTag("ru"));
        String grade = selectedGrade();
        HomeworkStatus status = selectedStatus();
        List<Homework> scoped = new ArrayList<>();
        for (Homework item : HomeworkRepository.items()) {
            if (student && !HomeworkRepository.STUDENT.equals(item.studentName)) continue;
            if (!student && grade != null && !grade.equals(item.grade)) continue;
            if (student && !"8Г".equals(item.grade)) continue;
            scoped.add(item);
        }
        int total = scoped.size();
        int review = 0;
        for (Homework item : scoped) {
            if (!item.status.isClosed()) review++;
        }
        homework.statTotal.statValue.setText(String.valueOf(total));
        homework.statReview.statValue.setText(String.valueOf(review));
        homework.statChecked.statValue.setText(String.valueOf(total - review));
        homework.tabAll.setText(getString(R.string.homework_tab_all, total));
        homework.tabReview.setText(getString(R.string.homework_tab_review, review));
        homework.tabAll.setBackgroundResource(reviewTab ? 0 : R.drawable.bg_tab_active);
        homework.tabReview.setBackgroundResource(reviewTab ? R.drawable.bg_tab_active : 0);
        homework.tabAll.setTextColor(getColor(reviewTab ? R.color.muted : R.color.text));
        homework.tabReview.setTextColor(getColor(reviewTab ? R.color.text : R.color.muted));

        List<Homework> visible = new ArrayList<>();
        for (Homework item : scoped) {
            if (reviewTab && (student ? item.status != HomeworkStatus.RETURNED : item.status.isClosed())) continue;
            if (status != null && item.status != status) continue;
            if (!query.isEmpty()) {
                String blob = (item.studentName + " " + item.topic + " " + item.assignmentNumber)
                        .toLowerCase(Locale.forLanguageTag("ru"));
                if (!blob.contains(query)) continue;
            }
            visible.add(item);
        }
        visible.sort((left, right) -> newestFirst
                ? Long.compare(right.submittedAt, left.submittedAt)
                : Long.compare(left.submittedAt, right.submittedAt));
        adapter.submit(visible);
        homework.empty.setVisibility(visible.isEmpty() ? View.VISIBLE : View.GONE);
        homework.list.setVisibility(visible.isEmpty() ? View.GONE : View.VISIBLE);
        homework.shown.setText(getString(R.string.homework_shown, visible.size(), total));

        int pending = 0;
        for (Homework item : HomeworkRepository.items()) {
            if (student && !HomeworkRepository.STUDENT.equals(item.studentName)) continue;
            if (!item.status.isClosed()) pending++;
        }
        int badgeId = student ? R.id.nav_works : R.id.nav_homework;
        if (binding.bottomNav.getMenu().findItem(badgeId) != null) {
            binding.bottomNav.getOrCreateBadge(badgeId).setNumber(pending);
        }
    }

    @Nullable
    private String selectedGrade() {
        int index = homework.gradeSpinner.getSelectedItemPosition();
        if (index <= 0 || index > HomeworkRepository.GRADES.length) return null;
        return HomeworkRepository.GRADES[index - 1];
    }

    @Nullable
    private HomeworkStatus selectedStatus() {
        int index = homework.statusSpinner.getSelectedItemPosition();
        HomeworkStatus[] values = HomeworkStatus.values();
        if (index <= 0 || index > values.length) return null;
        return values[index - 1];
    }

    private void showAdd() {
        DialogAddBinding form = DialogAddBinding.inflate(getLayoutInflater());
        List<String> labels = new ArrayList<>();
        for (String grade : HomeworkRepository.GRADES) labels.add(HomeworkRepository.formatGrade(grade));
        form.inputGrade.setAdapter(spinnerAdapter(labels));
        form.inputGrade.setSelection(3);
        Dialog dialog = dialog(form.getRoot());
        form.buttonCancel.setOnClickListener(v -> dialog.dismiss());
        form.buttonSave.setOnClickListener(v -> {
            String name = text(form.inputName.getText());
            String topic = text(form.inputTopic.getText());
            String number = text(form.inputNumber.getText());
            if (name.isEmpty() || topic.isEmpty() || number.isEmpty()) {
                Toast.makeText(this, R.string.add_required, Toast.LENGTH_SHORT).show();
                return;
            }
            int gradeIndex = Math.max(form.inputGrade.getSelectedItemPosition(), 0);
            Homework created = new Homework(
                    UUID.randomUUID().toString(),
                    name,
                    topic,
                    number,
                    HomeworkStatus.NEW,
                    null,
                    HomeworkRepository.GRADES[gradeIndex],
                    System.currentTimeMillis()
            );
            HomeworkRepository.items().add(0, created);
            reviewTab = false;
            homework.statusSpinner.setSelection(0);
            homework.search.setText("");
            homework.gradeSpinner.setSelection(gradeIndex + 1);
            Toast.makeText(this, R.string.add_added, Toast.LENGTH_SHORT).show();
            dialog.dismiss();
            refresh();
        });
        dialog.show();
    }

    private void showUpload() {
        DialogAssistantBinding form = DialogAssistantBinding.inflate(getLayoutInflater());
        form.form.setVisibility(View.VISIBLE);
        form.review.setVisibility(View.GONE);
        form.analysis.setVisibility(View.GONE);
        form.subtitle.setText(R.string.assistant_add_subtitle);
        form.note.setText(R.string.assistant_grade_disclaimer);
        form.actions.setVisibility(View.VISIBLE);
        setActionsEnabled(form, false);
        final String[] picked = {null};
        final Homework[] current = {null};
        List<String> subjects = SchoolCatalog.subjects();
        form.subjectSpinner.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, subjects));
        form.subjectSpinner.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                String subject = subjects.get(position);
                form.formatHint.setText(getString(R.string.assistant_formats_hint, subject, SchoolCatalog.formatsLabel(subject)));
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });
        form.attachForm.setOnClickListener(v -> chooseFile(name -> {
            picked[0] = name;
            form.attachForm.setText(name);
        }));
        Dialog dialog = fullDialog(form.getRoot());
        form.hideButton.setOnClickListener(v -> dialog.dismiss());
        form.upload.setOnClickListener(v -> beginUpload(form, dialog, current, picked[0]));
        form.attach.setOnClickListener(v -> chooseFile(name -> beginUpload(form, dialog, current, name)));
        form.attachAgain.setOnClickListener(v -> chooseFile(name -> beginUpload(form, dialog, current, name)));
        dialog.show();
    }

    private void beginUpload(DialogAssistantBinding form, Dialog dialog, Homework[] current, @Nullable String fileName) {
        String last = text(form.inputLast.getText());
        String first = text(form.inputFirst.getText());
        String middle = text(form.inputMiddle.getText());
        String grade = text(form.inputClass.getText());
        String topic = text(form.inputTopicField.getText());
        if (last.isEmpty() || first.isEmpty() || topic.isEmpty() || grade.isEmpty()) {
            Toast.makeText(this, R.string.add_required, Toast.LENGTH_SHORT).show();
            return;
        }
        if (current[0] == null) {
            current[0] = new Homework(
                    UUID.randomUUID().toString(),
                    last + " " + first + " " + middle.trim(),
                    topic,
                    "1",
                    HomeworkStatus.NEW,
                    null,
                    grade,
                    System.currentTimeMillis()
            );
            HomeworkRepository.items().add(0, current[0]);
        }
        Homework created = current[0];
        created.status = HomeworkStatus.NEW;
        refresh();
        form.form.setVisibility(View.GONE);
        form.review.setVisibility(View.VISIBLE);
        form.analysis.setVisibility(View.GONE);
        form.studentName.setText(created.studentName);
        form.meta.setText(getString(R.string.assistant_meta, HomeworkRepository.formatGrade(grade), topic, getString(R.string.assistant_number_placeholder)));
        applyPhase(form, created, fileName, "uploading");
        final int[] progress = {0};
        Handler handler = new Handler(Looper.getMainLooper());
        Runnable tick = new Runnable() {
            @Override
            public void run() {
                if (!dialog.isShowing()) return;
                progress[0] = Math.min(100, progress[0] + 8);
                form.progress.setProgress(progress[0]);
                form.progressLabel.setText(getString(R.string.assistant_loading, progress[0]));
                if (progress[0] < 100) {
                    handler.postDelayed(this, 160);
                } else {
                    String subject = String.valueOf(form.subjectSpinner.getSelectedItem());
                    boolean ok = fileName != null && SchoolCatalog.allowed(subject, fileName);
                    String phase = fileName == null ? "empty" : ok ? "criteria" : "error";
                    if ("error".equals(phase)) {
                        form.uploadError.setText(getString(R.string.assistant_format_error, subject, SchoolCatalog.formatsLabel(subject)));
                    }
                    created.status = HomeworkStatus.NEW;
                    applyPhase(form, created, fileName, phase);
                    refresh();
                }
            }
        };
        handler.post(tick);
    }

    private void applyPhase(DialogAssistantBinding form, Homework item, @Nullable String fileName, String phase) {
        boolean uploading = "uploading".equals(phase);
        boolean error = "error".equals(phase);
        boolean empty = "empty".equals(phase);
        boolean thinking = "thinking".equals(phase);
        boolean proposed = "proposed".equals(phase);
        boolean editing = "editing".equals(phase);
        boolean graded = "graded".equals(phase);
        boolean reviewed = proposed || editing || graded;
        if (uploading) form.subtitle.setText(R.string.assistant_loading_subtitle);
        else if (thinking) form.subtitle.setText(R.string.assistant_thinking_subtitle);
        else if (editing) form.subtitle.setText(R.string.assistant_editing_subtitle);
        else if (graded) form.subtitle.setText(R.string.assistant_graded_subtitle);
        else if (proposed) form.subtitle.setText(R.string.assistant_ready);
        else form.subtitle.setText(R.string.assistant_loaded_subtitle);
        HomeworkStatus status = thinking ? HomeworkStatus.AI
                : (proposed || editing) ? HomeworkStatus.WAITING
                : graded ? HomeworkStatus.RETURNED
                : HomeworkStatus.NEW;
        item.status = status;
        form.status.setText(status.label);
        form.status.setBackgroundResource(status.background);
        form.status.setTextColor(getColor(status.color));
        form.fileCard.setVisibility(fileName == null || empty ? View.GONE : View.VISIBLE);
        if (fileName != null) form.fileName.setText(fileName);
        form.fileCard.setBackgroundColor(error ? Color.parseColor("#FDEEEE") : Color.WHITE);
        form.fileName.setTextColor(error ? Color.parseColor("#D45353") : getColor(R.color.text));
        form.fileRemove.setVisibility(uploading || graded ? View.GONE : View.VISIBLE);
        form.fileOpen.setVisibility(!uploading && !error && !empty && fileName != null ? View.VISIBLE : View.GONE);
        form.progressBox.setVisibility(uploading ? View.VISIBLE : View.GONE);
        form.uploadError.setVisibility(error ? View.VISIBLE : View.GONE);
        form.attachAgain.setVisibility(empty ? View.VISIBLE : View.GONE);
        form.criterionLine.setVisibility(thinking ? View.VISIBLE : View.GONE);
        form.thinkLine.setVisibility(thinking ? View.VISIBLE : View.GONE);
        form.analysis.setVisibility(reviewed ? View.VISIBLE : View.GONE);
        form.getRoot().setTag(phase);
        form.scoreInput.setVisibility(editing ? View.VISIBLE : View.GONE);
        form.scoreValue.setVisibility(editing ? View.GONE : View.VISIBLE);
        form.scoreEdit.setVisibility(graded ? View.GONE : View.VISIBLE);
        form.scoreLabel.setText(graded ? R.string.assistant_final_score : R.string.assistant_recommended);
        paintScore(form);
        form.scoreEdit.setOnClickListener(v -> {
            form.scoreValue.setVisibility(View.GONE);
            form.scoreInput.setVisibility(View.VISIBLE);
            form.scoreInput.requestFocus();
        });
        if (form.scoreInput.getTag() == null) {
            form.scoreInput.setTag("bound");
            form.scoreInput.addTextChangedListener(new TextWatcher() {
                @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
                @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
                @Override public void afterTextChanged(Editable s) { paintScore(form); }
            });
            form.scoreInput.setOnFocusChangeListener((v, hasFocus) -> {
                if (hasFocus || "editing".equals(form.getRoot().getTag())) return;
                form.scoreInput.setVisibility(View.GONE);
                form.scoreValue.setVisibility(View.VISIBLE);
            });
        }
        form.accept.setText(graded ? R.string.assistant_graded_button : R.string.assistant_accept);
        form.accept.setBackgroundResource(graded ? R.drawable.bg_field : R.drawable.bg_accept);
        form.accept.setTextColor(getColor(graded ? R.color.text : R.color.white));
        form.input.setEnabled(!uploading && !thinking);
        form.input.setHint(uploading ? R.string.assistant_loading_placeholder : reviewed || thinking ? R.string.assistant_followup : R.string.assistant_criterion);
        form.change.setEnabled(reviewed);
        form.accept.setEnabled(proposed || editing);
        form.change.setAlpha(reviewed ? 1f : 0.45f);
        form.accept.setAlpha(proposed || editing ? 1f : 0.45f);
        form.fileRemove.setOnClickListener(v -> applyPhase(form, item, null, "empty"));
        form.change.setOnClickListener(v -> {
            if (reviewed) applyPhase(form, item, fileName, "editing");
        });
        form.send.setOnClickListener(v -> {
            if (!"criteria".equals(phase)) return;
            if (form.input.getText().toString().trim().isEmpty()) return;
            form.input.setText("");
            applyPhase(form, item, fileName, "thinking");
            new Handler(Looper.getMainLooper()).postDelayed(() -> applyPhase(form, item, fileName, "proposed"), 1400);
        });
        form.accept.setOnClickListener(v -> {
            if (!proposed && !editing) return;
            int value = 4;
            try {
                value = Integer.parseInt(form.scoreInput.getText().toString().trim());
            } catch (NumberFormatException ignored) {
                value = 4;
            }
            item.score = value;
            item.status = HomeworkStatus.RETURNED;
            applyPhase(form, item, fileName, "graded");
            refresh();
        });
        refresh();
    }

    private void paintScore(DialogAssistantBinding form) {
        int value = 4;
        try {
            value = Integer.parseInt(form.scoreInput.getText().toString().trim());
        } catch (NumberFormatException ignored) {
            value = 4;
        }
        int done = value >= 5 ? 4 : Math.max(0, Math.min(4, value - 1));
        form.scoreValue.setText(String.valueOf(value));
        form.scoreMeta.setText(getString(R.string.assistant_score_meta, done, done * 25));
    }

    private void setActionsEnabled(DialogAssistantBinding form, boolean enabled) {
        form.change.setEnabled(enabled);
        form.accept.setEnabled(enabled);
        form.change.setAlpha(enabled ? 1f : 0.45f);
        form.accept.setAlpha(enabled ? 1f : 0.45f);
    }

    private void chooseFile(FileChoice choice) {
        String[] files = SchoolCatalog.demoFiles();
        new android.app.AlertDialog.Builder(this)
                .setItems(files, (d, which) -> choice.onPick(files[which]))
                .show();
    }

    private interface FileChoice {
        void onPick(String name);
    }

    private Dialog fullDialog(View content) {
        Dialog dialog = dialog(content);
        Window window = dialog.getWindow();
        if (window != null) {
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        }
        padForSystemBars(content);
        return dialog;
    }

    private void showAssistant(@Nullable Homework item) {
        DialogAssistantBinding form = DialogAssistantBinding.inflate(getLayoutInflater());
        boolean review = item != null;
        form.review.setVisibility(review ? View.VISIBLE : View.GONE);
        form.analysis.setVisibility(review ? View.VISIBLE : View.GONE);
        form.actions.setVisibility(review ? View.VISIBLE : View.GONE);
        form.subtitle.setText(review ? R.string.assistant_ready : R.string.assistant_ask);
        form.note.setText(review ? R.string.assistant_grade_disclaimer : R.string.assistant_disclaimer);
        form.input.setHint(review ? R.string.assistant_followup : R.string.assistant_criterion);
        if (item != null) {
            form.studentName.setText(item.studentName);
            form.status.setText(item.status.label);
            form.status.setBackgroundResource(item.status.background);
            form.status.setTextColor(getColor(item.status.color));
            form.meta.setText(getString(
                    R.string.assistant_meta,
                    HomeworkRepository.formatGrade(item.grade),
                    item.topic,
                    item.assignmentNumber
            ));
            String shown = item.score == null ? "4" : String.valueOf(item.score);
            form.scoreValue.setText(shown);
            form.scoreInput.setText(shown);
            paintScore(form);
            form.scoreEdit.setOnClickListener(v -> {
                form.scoreValue.setVisibility(View.GONE);
                form.scoreInput.setVisibility(View.VISIBLE);
                form.scoreInput.requestFocus();
            });
            form.scoreInput.addTextChangedListener(new TextWatcher() {
                @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
                @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
                @Override public void afterTextChanged(Editable s) { paintScore(form); }
            });
            form.scoreInput.setOnFocusChangeListener((v, hasFocus) -> {
                if (hasFocus) return;
                form.scoreInput.setVisibility(View.GONE);
                form.scoreValue.setVisibility(View.VISIBLE);
            });
            form.scoreInput.setTag("bound");
        }
        Dialog dialog = dialog(form.getRoot());
        Window window = dialog.getWindow();
        if (window != null) {
            WindowCompat.setDecorFitsSystemWindows(window, false);
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        }
        padForSystemBars(form.getRoot());
        form.hideButton.setOnClickListener(v -> dialog.dismiss());
        form.fileRemove.setOnClickListener(v -> form.fileCard.setVisibility(View.GONE));
        form.fileOpen.setOnClickListener(v -> Toast.makeText(this, R.string.assistant_file_soon, Toast.LENGTH_SHORT).show());
        form.attach.setOnClickListener(v -> Toast.makeText(this, R.string.assistant_attach_soon, Toast.LENGTH_SHORT).show());
        form.change.setOnClickListener(v -> {
            form.comment.setEnabled(true);
            form.scoreValue.setVisibility(View.GONE);
            form.scoreInput.setVisibility(View.VISIBLE);
            form.comment.requestFocus();
        });
        form.send.setOnClickListener(v -> {
            String message = text(form.input.getText());
            if (message.isEmpty() || form.send.getTag() != null) return;
            form.send.setTag("busy");
            form.input.setText("");
            addLine(form, getString(R.string.assistant_you), message);
            String context = item == null ? null : item.studentName + ", " + item.topic;
            AssistantClient.ask(message, context, new AssistantClient.Callback() {
                @Override
                public void onReply(String title, String text) {
                    runOnUiThread(() -> {
                        form.send.setTag(null);
                        addLine(form, getString(R.string.assistant_title), title + "\n" + text);
                    });
                }

                @Override
                public void onError() {
                    runOnUiThread(() -> {
                        form.send.setTag(null);
                        addLine(form, getString(R.string.assistant_title), getString(R.string.assistant_offline));
                    });
                }
            });
        });
        form.accept.setOnClickListener(v -> {
            if (item == null) return;
            String raw = form.scoreInput.getVisibility() == View.VISIBLE
                    ? text(form.scoreInput.getText())
                    : form.scoreValue.getText().toString();
            try {
                int score = Integer.parseInt(raw.trim());
                if (score < 0 || score > 5) throw new NumberFormatException();
                item.score = score;
                item.status = HomeworkStatus.RETURNED;
                Toast.makeText(this, R.string.assistant_accepted, Toast.LENGTH_SHORT).show();
                dialog.dismiss();
                refresh();
            } catch (NumberFormatException error) {
                Toast.makeText(this, R.string.detail_bad_score, Toast.LENGTH_SHORT).show();
            }
        });
        dialog.show();
    }

    private void addLine(DialogAssistantBinding form, String author, String message) {
        TextView view = new TextView(this);
        view.setText(author + "\n" + message);
        view.setTextColor(getColor(R.color.text));
        view.setPadding(0, 24, 0, 0);
        form.messages.addView(view);
    }

    private void submitStudentWork() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(48, 24, 48, 8);
        List<String> subjects = SchoolCatalog.subjectsFor("8");
        Spinner spinner = new Spinner(this);
        spinner.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, subjects));
        TextView hint = new TextView(this);
        hint.setTextColor(getColor(R.color.faint));
        hint.setPadding(0, 16, 0, 16);
        TextView file = new TextView(this);
        file.setText(R.string.assistant_attach);
        file.setBackgroundResource(R.drawable.bg_field);
        file.setGravity(android.view.Gravity.CENTER);
        file.setPadding(0, 28, 0, 28);
        TextView error = new TextView(this);
        error.setTextColor(getColor(R.color.red));
        error.setPadding(0, 16, 0, 0);
        final String[] picked = {null};
        AdapterView.OnItemSelectedListener listener = new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                String subject = subjects.get(position);
                hint.setText(getString(R.string.assistant_formats_hint, subject, SchoolCatalog.formatsLabel(subject)));
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        };
        spinner.setOnItemSelectedListener(listener);
        file.setOnClickListener(v -> chooseFile(name -> {
            picked[0] = name;
            file.setText(name);
            error.setText("");
        }));
        box.addView(spinner);
        box.addView(hint);
        box.addView(file);
        box.addView(error);
        android.app.AlertDialog dialog = new android.app.AlertDialog.Builder(this)
                .setTitle(R.string.student_submit)
                .setView(box)
                .setPositiveButton(R.string.student_submit, null)
                .setNegativeButton(android.R.string.cancel, null)
                .create();
        dialog.setOnShowListener(shown -> dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String subject = String.valueOf(spinner.getSelectedItem());
            if (picked[0] == null) {
                error.setText(R.string.assistant_attach);
                return;
            }
            if (!SchoolCatalog.allowed(subject, picked[0])) {
                error.setText(getString(R.string.assistant_format_error, subject, SchoolCatalog.formatsLabel(subject)));
                return;
            }
            String bare = picked[0].replaceFirst("\\.[^.]+$", "");
            Homework created = new Homework(
                    UUID.randomUUID().toString(),
                    HomeworkRepository.STUDENT,
                    subject + ": " + bare,
                    "1",
                    HomeworkStatus.NEW,
                    null,
                    "8Г",
                    System.currentTimeMillis()
            );
            HomeworkRepository.items().add(0, created);
            dialog.dismiss();
            Toast.makeText(this, R.string.student_submitted, Toast.LENGTH_SHORT).show();
            reviewTab = false;
            showHomework();
            refresh();
            showStudentWork(created);
        }));
        dialog.show();
    }

    private void showJournal(boolean locked) {
        PageJournalBinding page = PageJournalBinding.inflate(getLayoutInflater(), binding.content, false);
        binding.content.removeAllViews();
        binding.content.addView(page.getRoot());
        final String[] number = {locked ? "8" : ""};
        final String[] letter = {locked ? "Г" : ""};
        final String[] person = {locked ? HomeworkRepository.STUDENT : ""};
        final String[] subject = {""};
        if (locked) {
            page.labelNumber.setVisibility(View.GONE);
            page.rowNumber.setVisibility(View.GONE);
            page.labelLetter.setVisibility(View.GONE);
            page.letterScroll.setVisibility(View.GONE);
            page.labelStudent.setVisibility(View.GONE);
            page.rowStudent.setVisibility(View.GONE);
        }
        page.exportCsv.setOnClickListener(v -> exportJournal(number, letter, person, subject, false));
        page.exportXlsx.setOnClickListener(v -> exportJournal(number, letter, person, subject, true));
        Runnable render = new Runnable() {
            @Override
            public void run() {
                if (locked) {
                    page.journalPath.setText(getString(R.string.journal_locked, number[0], letter[0], person[0]));
                } else if (number[0].isEmpty()) {
                    page.journalPath.setText(R.string.journal_hint);
                } else {
                    String path = number[0];
                    if (!letter[0].isEmpty()) path += " «" + letter[0] + "»";
                    if (!person[0].isEmpty()) path += " · " + person[0];
                    if (!subject[0].isEmpty()) path += " · " + subject[0];
                    page.journalPath.setText(path);
                }
                fillChips(page.rowNumber, SchoolCatalog.numbers(), number[0], value -> {
                    number[0] = value;
                    letter[0] = "";
                    person[0] = "";
                    subject[0] = "";
                    run();
                });
                boolean hasLetter = !number[0].isEmpty();
                page.labelLetter.setVisibility(!locked && hasLetter ? View.VISIBLE : View.GONE);
                page.letterScroll.setVisibility(!locked && hasLetter ? View.VISIBLE : View.GONE);
                fillChips(page.rowLetter, hasLetter ? SchoolCatalog.letters(number[0]) : new ArrayList<>(), letter[0], value -> {
                    letter[0] = value;
                    person[0] = "";
                    subject[0] = "";
                    run();
                });
                boolean hasStudent = hasLetter && !letter[0].isEmpty();
                page.labelStudent.setVisibility(!locked && hasStudent ? View.VISIBLE : View.GONE);
                page.rowStudent.setVisibility(!locked && hasStudent ? View.VISIBLE : View.GONE);
                fillChips(page.rowStudent, hasStudent ? SchoolCatalog.students(number[0], letter[0]) : new ArrayList<>(), person[0], value -> {
                    person[0] = value;
                    subject[0] = "";
                    run();
                });
                boolean hasSubject = !person[0].isEmpty();
                page.labelSubject.setVisibility(hasSubject ? View.VISIBLE : View.GONE);
                page.rowSubject.setVisibility(hasSubject ? View.VISIBLE : View.GONE);
                fillChips(page.rowSubject, hasSubject ? SchoolCatalog.subjectsFor(number[0]) : new ArrayList<>(), subject[0], value -> {
                    subject[0] = value;
                    run();
                });
                page.markTable.removeAllViews();
                boolean showMarks = hasSubject && !subject[0].isEmpty();
                page.journalSheet.setVisibility(showMarks ? View.VISIBLE : View.GONE);
                if (!showMarks) return;
                List<SchoolCatalog.Mark> marks = SchoolCatalog.journal(person[0], subject[0]);
                int graded = 0;
                int sum = 0;
                for (SchoolCatalog.Mark mark : marks) {
                    if (mark.score != null) {
                        graded += 1;
                        sum += mark.score;
                    }
                }
                page.sheetTitle.setText(subject[0]);
                if (graded == 0) {
                    page.sheetSummary.setText(getString(R.string.journal_summary_empty, graded, marks.size()));
                } else {
                    String average = String.format(Locale.forLanguageTag("ru"), "%.1f", sum / (double) graded);
                    page.sheetSummary.setText(getString(R.string.journal_summary, graded, marks.size(), average));
                }
                for (SchoolCatalog.Mark mark : marks) {
                    ItemJournalRowBinding row = ItemJournalRowBinding.inflate(getLayoutInflater(), page.markTable, false);
                    row.markTopic.setText(mark.topic);
                    row.markNumber.setText(getString(R.string.journal_number_label, mark.number));
                    paintStatus(row.markStatus, mark.state);
                    if (mark.score == null) {
                        row.markScore.setText(R.string.journal_empty_score);
                        row.markScore.setBackgroundResource(R.drawable.bg_score_empty);
                        row.markScore.setTextColor(getColor(R.color.faint));
                    } else {
                        row.markScore.setText(String.valueOf(mark.score));
                        row.markScore.setBackgroundResource(R.drawable.bg_score);
                        row.markScore.setTextColor(getColor(R.color.purple_ink));
                    }
                    page.markTable.addView(row.getRoot());
                }
            }
        };
        render.run();
    }

    private void paintStatus(TextView view, String state) {
        int background = R.drawable.bg_status_green;
        int color = R.color.green;
        if ("Загружена".equals(state)) {
            background = R.drawable.bg_status_gray;
            color = R.color.gray_ink;
        } else if ("Проверяет ИИ".equals(state) || "Ждёт решения".equals(state)) {
            background = R.drawable.bg_status_purple;
            color = R.color.purple_ink;
        } else if ("Не распознана".equals(state)) {
            background = R.drawable.bg_status_red;
            color = R.color.red;
        } else if ("Сомнения ИИ".equals(state)) {
            background = R.drawable.bg_status_amber;
            color = R.color.amber;
        }
        view.setText(state);
        view.setBackgroundResource(background);
        view.setTextColor(getColor(color));
    }

    private void exportJournal(String[] number, String[] letter, String[] person, String[] subject, boolean xlsx) {
        if (subject[0].isEmpty()) return;
        List<SchoolCatalog.Mark> marks = SchoolCatalog.journal(person[0], subject[0]);
        String classLabel = number[0] + " «" + letter[0] + "»";
        String[] headers = {
                getString(R.string.journal_col_topic),
                getString(R.string.journal_col_work),
                getString(R.string.journal_col_status),
                getString(R.string.journal_col_score),
                getString(R.string.journal_col_class),
                getString(R.string.journal_col_student),
                getString(R.string.journal_col_subject)
        };
        List<String[]> rows = new ArrayList<>();
        for (SchoolCatalog.Mark mark : marks) {
            rows.add(new String[]{
                    mark.topic,
                    mark.number,
                    mark.state,
                    mark.score == null ? getString(R.string.journal_empty_score) : String.valueOf(mark.score),
                    classLabel,
                    person[0],
                    subject[0]
            });
        }
        pendingExport = xlsx ? TableExport.xlsx(headers, rows) : TableExport.csv(headers, rows);
        String file = (number[0] + letter[0] + "_" + person[0].split(" ")[0] + "_" + subject[0]).replace(' ', '_');
        if (xlsx) saveXlsx.launch(file + ".xlsx");
        else saveCsv.launch(file + ".csv");
    }

    private void writePending(Uri uri) {
        if (uri == null || pendingExport == null) return;
        try (OutputStream stream = getContentResolver().openOutputStream(uri)) {
            if (stream == null) return;
            stream.write(pendingExport);
            Toast.makeText(this, R.string.journal_saved, Toast.LENGTH_SHORT).show();
        } catch (Exception error) {
            Toast.makeText(this, R.string.assistant_upload_error, Toast.LENGTH_SHORT).show();
        }
        pendingExport = null;
    }

    private void fillChips(LinearLayout row, List<String> items, String selected, FileChoice pick) {
        row.removeAllViews();
        for (String item : items) {
            TextView chip = new TextView(this);
            chip.setText(item);
            chip.setPadding(32, 22, 32, 22);
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
            );
            params.setMargins(0, 0, 16, 16);
            chip.setLayoutParams(params);
            boolean active = item.equals(selected);
            chip.setBackgroundResource(active ? R.drawable.bg_accept : R.drawable.bg_field);
            chip.setTextColor(getColor(active ? R.color.white : R.color.text));
            chip.setOnClickListener(v -> pick.onPick(item));
            row.addView(chip);
        }
    }

    private void showStudentWork(Homework item) {
        DialogStudentWorkBinding form = DialogStudentWorkBinding.inflate(getLayoutInflater());
        form.workTitle.setText(item.topic);
        form.workStatus.setText(item.status.label);
        form.workStatus.setBackgroundResource(item.status.background);
        form.workStatus.setTextColor(getColor(item.status.color));
        int step = stepOf(item.status);
        int[] labels = {
                R.string.student_step_1,
                R.string.student_step_2,
                R.string.student_step_3,
                R.string.student_step_4,
                R.string.student_step_5,
                R.string.student_step_6
        };
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < labels.length; i++) {
            String mark = item.status == HomeworkStatus.RETURNED || i + 1 < step ? "● " : i + 1 == step ? "→ " : "○ ";
            text.append(mark).append(getString(labels[i]));
            if (i < labels.length - 1) text.append('\n');
        }
        form.workSteps.setText(text);
        if (item.status == HomeworkStatus.UNREADABLE || item.status == HomeworkStatus.UNSURE) {
            int reason = item.status == HomeworkStatus.UNREADABLE ? R.string.student_unreadable : R.string.student_unsure;
            form.workNote.setVisibility(View.VISIBLE);
            form.workNote.setText(getString(reason) + " " + getString(R.string.student_manual));
        }
        if (item.status == HomeworkStatus.RETURNED) {
            int score = item.score == null ? 0 : item.score;
            form.workEnd.setVisibility(View.VISIBLE);
            form.workEnd.setText(getString(R.string.student_end_grade, score) + "\n"
                    + getString(R.string.student_end_returned) + "\n"
                    + getString(R.string.student_end_report));
        }
        dialog(form.getRoot()).show();
    }

    private int stepOf(HomeworkStatus status) {
        if (status == HomeworkStatus.NEW || status == HomeworkStatus.UNREADABLE) return 1;
        if (status == HomeworkStatus.AI) return 3;
        if (status == HomeworkStatus.WAITING || status == HomeworkStatus.UNSURE) return 4;
        if (status == HomeworkStatus.CHECKED) return 5;
        return 6;
    }

    private Dialog dialog(View content) {
        Dialog dialog = new Dialog(this);
        dialog.setContentView(content);
        Window window = dialog.getWindow();
        if (window != null) {
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        }
        return dialog;
    }

    private void padForSystemBars(View view) {
        int left = view.getPaddingLeft();
        int top = view.getPaddingTop();
        int right = view.getPaddingRight();
        int bottom = view.getPaddingBottom();
        ViewCompat.setOnApplyWindowInsetsListener(view, (target, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            target.setPadding(left + bars.left, top + bars.top, right + bars.right, bottom + bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(view);
    }

    private static String text(@Nullable CharSequence value) {
        return value == null ? "" : value.toString().trim();
    }
}
