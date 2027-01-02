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
            hero = page.locator('.hero .duo')
            assert hero.locator('a.feature-link').evaluate_all('links => links.map(a=>a.getAttribute("href"))') == ['turbulence/', 'cylinder/']
            assert hero.locator('a[href="turbulence/#re400"]').count()==1
            assert page.locator('.vc a[href="boltzmann/#cylinder-kn"]').count()==1
            assert page.locator('img[src="turbulence/card.webp"]').count()==1
            vortex = hero.locator('.vortex img')
            vortex.evaluate('img => img.decode()')
            assert vortex.evaluate('img => img.naturalWidth')==1200
            assert hero.locator('video').get_attribute('poster')=='assets/hero_cylinder.jpg'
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
                assert archive.endswith('/refs/tags/v0.16.2.zip')
                assert 'v0.16.0' in text and '--compile' not in text
                assert ('Steady flows only' in text) == bool(ext)
                cols = page.locator('#package-costs tr[data-scheme="'+key+'"] td').all_text_contents()
                assert len(cols)==5
                for n in range(3):
                    page.select_option('#tx-cpu',index=n)
                    assert cols[n+2]+' ms.' in page.locator('#tx-status').inner_text()
            for target in ('docs/dg.md', 'docs/hard-sphere-016.md', 'actions/runs/53022353665'):
                assert page.locator('#dg-016 a[href$="'+target+'"]').count()==1, target
            assert page.locator('#source-016').count()==1
            page.goto(root+path+'#package-costs',wait_until='domcontentloaded')
            page.wait_for_selector('#package-costs[open]')
            assert page.locator('#package-costs tbody tr').count()==21
            page.goto(root+path+'#all-costs',wait_until='domcontentloaded')
            page.wait_for_selector('#all-costs[open]')
            assert page.locator('#all-costs tbody tr').count()==21
        for width in (1280,851,768,720,719,390,320):
            page.set_viewport_size(dict(width=width,height=850))
            page.wait_for_timeout(85)
            if not path:
                # The cylinder comparison now leads the hero, followed by the two features.
                plate = page.locator('.hero .kn-plate')
                assert plate.evaluate('el=>el.scrollWidth<=el.clientWidth+1'), (width,'cylinder plate')
                assert plate.locator('a[href="boltzmannFoam/#lofthouse"]').count()==1
                if width<=760:
                    assert not plate.locator('.kn-wide').is_visible()
                    for case in ('05','25','01'):
                        plate.locator('label[for="kn'+case+'"]').click()
                        active = plate.locator('.kn-one:visible')
                        assert active.count()==1
                        assert active.get_attribute('href')=='assets/cylinder-kn'+case+'.png'
                        active.locator('img').evaluate('img=>img.decode()')
                else:
                    assert not plate.locator('fieldset').is_visible()
                    plate.locator('.kn-wide img').evaluate('img=>img.decode()')
                page.evaluate('window.scrollTo(0,0)')
                lead = plate.bounding_box()
                assert lead['y'] < 480 and lead['x'] + lead['width'] <= width+1, (width,lead)
                first = vortex.bounding_box()
                second = hero.locator('video').bounding_box()
                assert first['y'] >= lead['y']+lead['height']-1, (width,first)
                assert first['x'] + first['width'] <= width, (width,first)
                assert hero.evaluate('el=>el.scrollWidth<=el.clientWidth+1'), width
                if width>=720:
                    assert abs(first['y'] - second['y'])<2 and abs(first['height'] - second['height'])<2, (width,first,second)
                    assert first['x'] + first['width'] < second['x']
                else:
                    assert first['y'] + first['height'] < second['y']
                    assert abs(first['width'] - second['width'])<2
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
        print('Passed all seven widths',flush=True)
    browser.close()
server.shutdown()
