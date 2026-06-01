@echo off
mysql -u root -p1qaz2wsx -e "USE policy_guide; SELECT COUNT(*) as nodes FROM process_nodes; SELECT COUNT(*) as regs FROM regulations; SELECT name FROM process_nodes;"
pause
