from __future__ import annotations

import argparse
import json

from features.edu_import.service import pilot, rollback, status, verify


def main() -> None:
    parser = argparse.ArgumentParser(description="Пилотный импорт учебного архива в библиотеку UrokAI")
    parser.add_argument("command", choices=["inventory", "dry-run", "pilot", "resume", "status", "verify", "rollback"])
    parser.add_argument("--refresh", action="store_true", help="Заново прочитать каталог архива")
    args = parser.parse_args()
    if args.command == "inventory":
        from features.edu_import.service import inventory, write_classification_report, write_encoding_report

        payload = inventory(force=args.refresh)
        print(json.dumps(payload["counts"], ensure_ascii=False))
        print("encoding", write_encoding_report(payload))
        print("classified", write_classification_report(payload))
    elif args.command == "dry-run":
        print(json.dumps({key: pilot(dry_run=True, force_inventory=args.refresh)[key] for key in (
            "selected_files", "selected_bytes", "missing", "imported_materials", "failed_materials",
        )}, ensure_ascii=False, indent=2))
    elif args.command in {"pilot", "resume"}:
        result = pilot(force_inventory=args.refresh)
        print(json.dumps({
            "selected_files": result["selected_files"],
            "imported_materials": result["imported_materials"],
            "unchanged_materials": result["unchanged_materials"],
            "failed_materials": result["failed_materials"],
            "missing": result["missing"],
        }, ensure_ascii=False, indent=2))
    elif args.command == "status":
        print(json.dumps(status(), ensure_ascii=False))
    elif args.command == "verify":
        print(json.dumps(verify(), ensure_ascii=False, indent=2))
    elif args.command == "rollback":
        print(json.dumps({"removed": rollback()}, ensure_ascii=False))


if __name__ == "__main__":
    main()
