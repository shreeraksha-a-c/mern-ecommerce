
import ast

from pathlib import Path


# ==========================================
# FILE CONFIGURATION
# ==========================================

MAIN_FILE = Path(__file__).resolve().parent / "main.py"


# ==========================================
# SAFE REPLACEMENT HELPER
# ==========================================

def replace_once(source, old, new):

    count = source.count(old)

    if count != 1:

        raise RuntimeError(

            "Expected exactly one matching section. "
            f"Found {count}. "
            "No changes have been saved."

        )

    return source.replace(
        old,
        new,
        1
    )


# ==========================================
# INTEGRATE BACKGROUND SYNCHRONIZATION
# ==========================================

def integrate():

    original = MAIN_FILE.read_text(
        encoding="utf-8"
    )

    if 'VERSION = "2.4.0"' in original:

        print(
            "Product synchronization "
            "is already integrated."
        )

        return

    updated = original

    # ======================================
    # IMPORT BACKGROUND WORKER
    # ======================================

    updated = replace_once(

        updated,

        "from database import client",

        """from database import client

from sync_worker import (
    start_product_sync,
    stop_product_sync,
    get_sync_status
)"""

    )

    # ======================================
    # UPDATE SERVICE VERSION
    # ======================================

    updated = replace_once(

        updated,

        'VERSION = "2.3.0"',

        'VERSION = "2.4.0"'

    )

    # ======================================
    # START AND STOP BACKGROUND WORKER
    # ======================================

    updated = replace_once(

        updated,

        """    yield

    print("Wardrobe's AI Service shutting down.")""",

        """    # Start automatic product synchronization.
    await start_product_sync()

    try:

        yield

    finally:

        await stop_product_sync()

        print("Wardrobe's AI Service shutting down.")"""

    )

    # ======================================
    # EXTEND HEALTH ENDPOINT
    # ======================================

    updated = replace_once(

        updated,

        '"active_ai_requests": len(_background_tasks)',

        '''"active_ai_requests": len(_background_tasks),

        "product_sync_enabled": True,

        "product_sync": get_sync_status()'''

    )

    # ======================================
    # VALIDATE PYTHON SYNTAX
    # ======================================

    ast.parse(updated)

    # ======================================
    # SAVE UPDATED MAIN FILE
    # ======================================

    MAIN_FILE.write_text(
        updated,
        encoding="utf-8"
    )

    print("\n" + "=" * 60)

    print("PRODUCT SYNCHRONIZATION INTEGRATED")

    print("=" * 60)

    print("Service version: 2.4.0")

    print("Automatic synchronization: Enabled")

    print("Existing shopping pipeline: Preserved")

    print("Conversation memory: Preserved")

    print("Gender-aware recommendations: Preserved")

    print("Local outfit engine: Preserved")

    print("Python syntax validation: PASSED")

    print("=" * 60)


if __name__ == "__main__":

    try:

        integrate()

    except Exception as error:

        print(
            "Integration failed:",
            str(error)
        )

        raise SystemExit(1)
