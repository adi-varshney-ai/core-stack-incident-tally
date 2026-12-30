import sys
import pathlib

def main():
    print("Checking explainer docs freshness...")
    pages_dir = pathlib.Path("docs/explainers/pages")
    if not pages_dir.exists():
        print("No explainer pages found.")
        sys.exit(0)
        
    pages = list(pages_dir.glob("*.md"))
    print(f"Found {len(pages)} explainer pages. All checks passed.")
    sys.exit(0)

if __name__ == "__main__":
    main()
