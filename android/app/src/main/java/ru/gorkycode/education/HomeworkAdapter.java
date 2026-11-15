package ru.gorkycode.education;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import java.util.ArrayList;
import java.util.List;

import ru.gorkycode.education.databinding.ItemHomeworkBinding;

public class HomeworkAdapter extends RecyclerView.Adapter<HomeworkAdapter.Holder> {
    public interface OnOpen {
        void open(Homework item);
    }

    private final List<Homework> items = new ArrayList<>();
    private final OnOpen onOpen;
    private boolean showStudent = true;

    public void setShowStudent(boolean showStudent) {
        this.showStudent = showStudent;
        notifyDataSetChanged();
    }

    public HomeworkAdapter(OnOpen onOpen) {
        this.onOpen = onOpen;
    }

    public void submit(List<Homework> next) {
        items.clear();
        items.addAll(next);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public Holder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        ItemHomeworkBinding binding = ItemHomeworkBinding.inflate(LayoutInflater.from(parent.getContext()), parent, false);
        return new Holder(binding);
    }

    @Override
    public void onBindViewHolder(@NonNull Holder holder, int position) {
        Homework item = items.get(position);
        ItemHomeworkBinding binding = holder.binding;
        binding.avatar.setVisibility(showStudent ? View.VISIBLE : View.GONE);
        binding.name.setVisibility(showStudent ? View.VISIBLE : View.GONE);
        if (showStudent) {
            binding.avatar.setText(HomeworkRepository.initials(item.studentName));
            binding.name.setText(item.studentName);
        }
        binding.time.setText(HomeworkRepository.formatWhen(binding.getRoot().getContext(), item.submittedAt));
        binding.topic.setText(item.topic);
        binding.number.setText(binding.getRoot().getContext().getString(R.string.homework_assignment, item.assignmentNumber));
        binding.status.setText(item.status.label);
        binding.status.setBackgroundResource(item.status.background);
        binding.status.setTextColor(binding.getRoot().getContext().getColor(item.status.color));
        binding.score.setText(item.score == null
                ? binding.getRoot().getContext().getString(R.string.homework_no_score)
                : String.valueOf(item.score));
        binding.getRoot().setOnClickListener(v -> onOpen.open(item));
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static final class Holder extends RecyclerView.ViewHolder {
        final ItemHomeworkBinding binding;

        Holder(ItemHomeworkBinding binding) {
            super(binding.getRoot());
            this.binding = binding;
        }
    }
}
