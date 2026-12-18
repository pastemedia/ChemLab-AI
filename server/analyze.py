"""Restricted ChemMCP Python interface. Input is one molecular SMILES string."""
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent / 'vendor'))
from chemmcp.tools.molecule_weight import MoleculeWeight
from chemmcp.tools.functional_groups import FunctionalGroups
from rdkit import Chem


def analyse(smiles):
    if not isinstance(smiles, str) or not 1 <= len(smiles) <= 512 or any(c.isspace() for c in smiles):
        raise ValueError("Invalid structure")
    mol = Chem.MolFromSmiles(smiles)
    if not mol or mol.GetNumAtoms() > 180:
        raise ValueError("Invalid or oversized structure")
    mass = MoleculeWeight()(smiles)
    if not isinstance(mass, float) or not math.isfinite(mass):
        raise ValueError("Unavailable mass")
    groups = FunctionalGroups()(smiles)
    if groups.startswith("This molecule does not"):
        groups = "No match in the supported functional group list."
    return {'mass': mass, 'groups': groups}


if __name__ == '__main__':
    print(json.dumps(analyse(json.load(sys.stdin)['smiles'])))
