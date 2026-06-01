#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import sys
import os

def ocr_image(file_path):
    try:
        from rapidocr_onnxruntime import RapidOCR
        engine = RapidOCR()
        result, _ = engine(file_path)
        if result is None:
            return None
        texts = []
        for line in result:
            texts.append(line[1])
        return '\n'.join(texts)
    except Exception as e:
        return "[OCR错误: " + str(e) + "]"

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("[错误] 缺少文件路径")
        sys.exit(1)
    
    file_path = sys.argv[1]
    output_file = sys.argv[2] if len(sys.argv) > 2 else None
    
    if not os.path.exists(file_path):
        print("[错误] 文件不存在")
        sys.exit(1)
    
    ext = os.path.splitext(file_path)[1].lower()
    
    try:
        content = None
        
        if ext in ['.txt', '.md']:
            with open(file_path, 'r', encoding='utf-8') as f:
                content = f.read()
        elif ext == '.pdf':
            try:
                import pdfplumber
                text = ""
                with pdfplumber.open(file_path) as pdf:
                    for page in pdf.pages:
                        page_text = page.extract_text()
                        if page_text:
                            text += page_text + "\n"
                if text and text.strip():
                    content = text
                else:
                    content = ocr_image(file_path)
            except:
                content = ocr_image(file_path)
        elif ext in ['.jpg', '.jpeg', '.png', '.bmp', '.tiff', '.tif', '.webp']:
            content = ocr_image(file_path)
        elif ext in ['.docx', '.doc']:
            try:
                import mammoth
                with open(file_path, 'rb') as docx_file:
                    result = mammoth.convert_to_markdown(docx_file)
                    content = result.value if hasattr(result, 'value') else str(result)
            except Exception as e:
                content = "[DOCX处理失败: " + str(e) + "]"
        else:
            content = "[不支持格式: " + ext + "]"
        
        print(content)
        
        # 如果有输出文件，写入文件
        if output_file:
            with open(output_file, 'w', encoding='utf-8') as f:
                f.write(content)
    except Exception as e:
        error_msg = "[错误: " + str(e) + "]"
        print(error_msg)
        if output_file:
            with open(output_file, 'w', encoding='utf-8') as f:
                f.write(error_msg)
