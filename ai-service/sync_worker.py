
import asyncio
import time
import logging

from datetime import datetime, timezone

from product_sync import (
    synchronize_products,
    SYNC_INTERVAL_SECONDS
)


# ==========================================
# CONFIGURATION
# ==========================================

logger = logging.getLogger("wardrobe.product_sync")

_sync_task = None

_stop_event = None


# ==========================================
# SYNCHRONIZATION STATUS
# ==========================================

_sync_status = {

    "enabled": False,

    "running": False,

    "interval_seconds": SYNC_INTERVAL_SECONDS,

    "last_started_at": None,

    "last_completed_at": None,

    "last_success_at": None,

    "last_duration_seconds": None,

    "successful_cycles": 0,

    "failed_cycles": 0,

    "last_result": None,

    "last_error": None

}


# ==========================================
# TIMESTAMP HELPER
# ==========================================

def current_timestamp():

    return datetime.now(
        timezone.utc
    ).isoformat()


# ==========================================
# PUBLIC HEALTH STATUS
# ==========================================

def get_sync_status():

    return dict(_sync_status)


# ==========================================
# EXECUTE ONE SYNCHRONIZATION CYCLE
# ==========================================

async def run_sync_cycle():

    started = time.perf_counter()

    _sync_status["running"] = True

    _sync_status["last_started_at"] = (
        current_timestamp()
    )

    try:

        # Run blocking database operations and
        # embedding generation outside the event loop.

        result = await asyncio.to_thread(
            synchronize_products,
            dry_run=False
        )

        # Do not expose internal database errors
        # through the public health endpoint.

        _sync_status["last_result"] = {

            key: value

            for key, value in result.items()

            if key in {

                "success",

                "skipped",

                "total_products",

                "new_products",

                "regenerated_embeddings",

                "metadata_updates",

                "unchanged_products",

                "deleted_embeddings",

                "failed_products",

                "duration_seconds"

            }

        }

        if result.get("skipped"):

            logger.info(
                "Product synchronization already running."
            )

            return

        if result.get("success"):

            _sync_status["successful_cycles"] += 1

            _sync_status["last_success_at"] = (
                current_timestamp()
            )

            _sync_status["last_error"] = None

            print(
                "\n[Wardrobe Product Sync] "
                "Synchronization completed."
            )

            print(
                "Products:",
                result.get("total_products", 0)
            )

            print(
                "New products:",
                result.get("new_products", 0)
            )

            print(
                "Regenerated embeddings:",
                result.get(
                    "regenerated_embeddings",
                    0
                )
            )

            print(
                "Metadata updates:",
                result.get("metadata_updates", 0)
            )

            print(
                "Unchanged products:",
                result.get("unchanged_products", 0)
            )

            print(
                "Deleted embeddings:",
                result.get("deleted_embeddings", 0)
            )

        else:

            _sync_status["failed_cycles"] += 1

            _sync_status["last_error"] = (
                "Product synchronization failed."
            )

            logger.warning(
                "Synchronization failed. "
                "Will retry during the next cycle."
            )

    except Exception as error:

        _sync_status["failed_cycles"] += 1

        _sync_status["last_error"] = (
            type(error).__name__
        )

        logger.warning(
            "Synchronization error: %s",
            type(error).__name__
        )

    finally:

        _sync_status["running"] = False

        _sync_status["last_completed_at"] = (
            current_timestamp()
        )

        _sync_status["last_duration_seconds"] = round(

            time.perf_counter() - started,

            3

        )


# ==========================================
# CONTINUOUS BACKGROUND WORKER
# ==========================================

async def synchronization_loop(stop_event):

    print(
        "[Wardrobe Product Sync] "
        "Background worker started."
    )

    try:

        while not stop_event.is_set():

            # Immediately reconcile the catalog
            # after the service starts.

            await run_sync_cycle()

            if stop_event.is_set():

                break

            # Wait without blocking customer requests.
            # Shutdown can interrupt this waiting period.

            try:

                await asyncio.wait_for(

                    stop_event.wait(),

                    timeout=SYNC_INTERVAL_SECONDS

                )

            except asyncio.TimeoutError:

                continue

    finally:

        _sync_status["enabled"] = False

        print(
            "[Wardrobe Product Sync] "
            "Background worker stopped."
        )


# ==========================================
# START BACKGROUND SYNCHRONIZATION
# ==========================================

async def start_product_sync():

    global _sync_task
    global _stop_event

    if (
        _sync_task is not None
        and not _sync_task.done()
    ):

        return

    _stop_event = asyncio.Event()

    _sync_status["enabled"] = True

    _sync_task = asyncio.create_task(

        synchronization_loop(_stop_event),

        name="wardrobe-product-sync"

    )

    print(
        "[Wardrobe Product Sync] "
        f"Automatic synchronization enabled "
        f"every {SYNC_INTERVAL_SECONDS} seconds."
    )


# ==========================================
# GRACEFUL SHUTDOWN
# ==========================================

async def stop_product_sync():

    global _sync_task
    global _stop_event

    if _stop_event is not None:

        _stop_event.set()

    if _sync_task is not None:

        # Allow an active database operation
        # to finish before shutting down.

        await _sync_task

    _sync_task = None

    _stop_event = None

    _sync_status["enabled"] = False

    _sync_status["running"] = False
