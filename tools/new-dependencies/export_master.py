"""Validate the consolidated Excel master and export the three website datasets."""
import argparse
import json
import sys
import importlib.util
from pathlib import Path
from catalogue import build


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('workbook',nargs='?',type=Path,default=Path(__file__).with_name('AIST_Explorer_Master.xlsx'))
    parser.add_argument('--output-dir',type=Path,default=Path(__file__).with_name('data'))
    parser.add_argument('--check-only',action='store_true',help='Validate and build in memory; write no files')
    parser.add_argument('--readiness-master',type=Path,help='Optional draft Stage Gate Readiness workbook')
    parser.add_argument('--compat-explorer',type=Path,help='Published Explorer JSON to compare for compatible assessments')
    parser.add_argument('--compat-catalogue',type=Path,help='Published assessment catalogue to compare')
    parser.add_argument('--compat-guidance',type=Path,help='Published Stage Gate guidance to compare')
    args=parser.parse_args()
    try:
        data=build(args.workbook)
        if args.readiness_master:
            spec=importlib.util.spec_from_file_location('readiness_export',Path(__file__).resolve().parents[1]/'project-readiness'/'export_readiness.py')
            module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
            read=lambda p: json.loads(p.read_text(encoding='utf-8')) if p else None
            data['stage-gate-readiness.json']=module.build(args.readiness_master,args.workbook,data['explorer-data.json'],
                data['explorer_catalog.json'],data['stage-gate-guidance.json'],read(args.compat_explorer),read(args.compat_catalogue),read(args.compat_guidance))
        elif args.compat_explorer or args.compat_catalogue or args.compat_guidance:
            raise ValueError('Compatibility inputs require --readiness-master.')
        encoded={name:json.dumps(payload,ensure_ascii=False,indent=2,allow_nan=False)+'\n' for name,payload in data.items()}
        if not args.check_only:
            args.output_dir.mkdir(parents=True,exist_ok=True)
            for name,content in encoded.items():
                target=args.output_dir/name
                temp=target.with_suffix('.json.tmp')
                temp.write_text(content,encoding='utf-8')
                temp.replace(target)
        counts=data['explorer_catalog.json']['counts']
        print('Validation passed: '+', '.join(f'{v} {k}' for k,v in counts.items()))
        print('Check-only: no files written.' if args.check_only else f'Exported {len(data)} JSON files to {args.output_dir.resolve()}')
        return 0
    except (ValueError,KeyError,OSError,TypeError) as exc:
        print(f'ERROR: {exc}',file=sys.stderr)
        return 1


if __name__=='__main__':
    raise SystemExit(main())

