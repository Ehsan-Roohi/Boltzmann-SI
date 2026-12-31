"""Browser checks for the shared site navigation, news and solver commands."""
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import shutil
import threading
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

server = ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory='docs'))
threading.Thread(target=server.serve_forever,daemon=True).start()
root = 'http://127.0.0.1:%d/' % server.server_port
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('google-chrome'),headless=True)
    page = browser.new_page()
    page.set_default_timeout(5000)
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(root) else r.abort())
    for path in ['', 'news/', 'turbulence/', 'boltzmannFoam/', 'theory/methods/dvm/']:
        print('Checking',root+path,flush=True)
        suffix = '?scheme=TENO7#scheme-picker' if path=='boltzmannFoam/' else ''
        page.goto(root+path+suffix,wait_until='domcontentloaded')
        page.wait_for_selector('nav#si-nav.si-ready')
        nav = page.locator('#si-nav')
        if not path:
            assert page.locator('#news li').count()==3
        if path=='news/':
            assert page.locator('.entries li').count()>=24
        if path=='boltzmannFoam/':
            picker=page.locator('#transport-choice')
            assert picker.input_value()=='TENO7'
            keys=picker.locator('option').evaluate_all('opts=>opts.map(o=>o.value)')
            assert len(set(keys))==21 and 'TENO7' in keys
            for key in keys:
                picker.select_option(key)
                assert '--scheme '+key+' ' in page.locator('#tx-command').inner_text()
                text=page.locator('#tx-status').inner_text()
                assert 'undefined' not in text and ' ms.' in text
                ext=picker.locator('option:checked').get_attribute('data-cells')
                archive=page.locator('#tx-package').get_attribute('href')
                if ext:
                    assert archive.endswith('/58fcbedb5655b5095a21b6e615f54c6e5998a45d.zip')
                    assert '--compile' in text
                else:
                    assert archive.endswith('/refs/heads/main.zip')
            page.goto(root+path+'#all-costs',wait_until='domcontentloaded')
            page.wait_for_selector('#all-costs[open]')
            assert page.locator('#all-costs tbody tr').count()==21
        for width in (1280,851,768,390,320):
            page.set_viewport_size(dict(width=width,height=850))
            page.wait_for_timeout(85)
            button=page.locator('.si-toggle')
            if width<=850:
                button.click()
            assert nav.evaluate('n=>n.scrollWidth<=n.clientWidth+2'),(path,width,'navigation overflow')
            for title in ('Software','Library','Research','Discoveries','About'):
                item=nav.locator('details').filter(has=page.locator('summary',has_text=title))
                item.locator('summary').click()
                panel=item.locator('.si-panel')
                box=panel.bounding_box()
                assert box and box['x']>=-1 and box['x']+box['width']<=width+1,(path,width,title,box)
                page.keyboard.press('Escape')
                assert not panel.is_visible(),(path,'Escape',title)
            if width<=850:
                button.click()
                assert not nav.locator('summary').first.is_visible()
        print('Passed all five widths',flush=True)
    browser.close()
server.shutdown()
