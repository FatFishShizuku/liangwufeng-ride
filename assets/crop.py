from PIL import Image
im = Image.open('source.webp').convert('RGB')
imgs = [Image.open(n + '.webp') for n in ('front', 'side', 'back')]
h = 300
res = []
for c in imgs:
    res.append(c.resize((round(c.width * h / c.height), h), Image.LANCZOS))
w = sum(i.width for i in res) + 20 * 4
sheet = Image.new('RGB', (w, h + 20), (255, 255, 255))
x = 20
for i in res:
    sheet.paste(i, (x, 10)); x += i.width + 20
sheet.save('sheet.webp', 'WEBP', quality=88, method=6)
print(sheet.size)