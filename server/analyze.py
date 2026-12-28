"""Restricted ChemMCP Python interface. Input is one molecular SMILES string."""
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent / "vendor"))

_weight_tool = None
_groups_tool = None


def _get_tools():
    """Lazily import and cache ChemMCP/RDKit tool instances once per worker process."""
    global _weight_tool, _groups_tool
    if _weight_tool is None or _groups_tool is None:
        from chemmcp.tools.functional_groups import FunctionalGroups
        from chemmcp.tools.molecule_weight import MoleculeWeight

        _weight_tool = MoleculeWeight()
        _groups_tool = FunctionalGroups()
    return _weight_tool, _groups_tool


def analyse(smiles):
    if (
        not isinstance(smiles, str)
        or not 1 <= len(smiles) <= 512
        or any(ch.isspace() for ch in smiles)
    ):
        raise ValueError("Invalid structure")

    from rdkit import Chem

    mol = Chem.MolFromSmiles(smiles)
    if not mol or mol.GetNumAtoms() > 180:
        raise ValueError("Invalid or oversized structure")

    weight_tool, groups_tool = _get_tools()
    mass = weight_tool(smiles)
    if not isinstance(mass, float) or not math.isfinite(mass):
        raise ValueError("Unavailable mass")

    groups = groups_tool(smiles)
    if groups.startswith("This molecule does not"):
        groups = "No match in the supported functional group list."

    return {"mass": mass, "groups": groups}


if __name__ == "__main__":
    print(json.dumps(analyse(json.load(sys.stdin)["smiles"])))
