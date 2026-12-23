"""Blender-built sculptures, one module per exhibit, built into the rooms by build_rooms.py.

A piece is a module in this folder, named after its exhibit id with dashes as underscores, that defines:
- EXHIBIT_ID: the exhibit id from src/data/museum-curation.json.
- build(kit, spec): builds the piece with the Kit it is handed (see kit.py); spec is the plan's sculpture spec.
Pieces are discovered on import. Their materials are plan materials (MATERIALS in src/lib/museum/plan.ts), so the
browser has them too; a piece's own are named after its exhibit id.
"""
import importlib
import pkgutil

from .kit import Kit, make_material

# Modules in this folder that are not pieces.
_SHARED = {"kit", "parts", "preview"}


def build_all(scene, mats, specs, br, assets):
    """Builds each spec's piece into build_rooms' `scene` with the plan's materials `mats`. `br` is the build_rooms
    module. A spec whose piece isn't written yet is skipped with a note."""
    for spec in specs:
        module = REGISTRY.get(spec["id"])
        if module is None:
            print(f"sculpture {spec['id']}: no piece yet, its stand in {spec['room']} stays empty")
            continue
        kit = Kit(scene, mats, spec, br, assets)
        module.build(kit, spec)
        kit.finish()


def _discover():
    """Imports every piece module, by exhibit id."""
    registry = {}
    for info in pkgutil.iter_modules(__path__):
        if info.name in _SHARED or info.name.startswith("_"):
            continue
        module = importlib.import_module(f"{__name__}.{info.name}")
        if module.EXHIBIT_ID in registry:
            raise ValueError(f"{info.name} and {registry[module.EXHIBIT_ID].__name__} both build {module.EXHIBIT_ID}")
        registry[module.EXHIBIT_ID] = module
    return registry


REGISTRY = _discover()
