"""Generates FICTIONAL sample layouts (QND95 / Qatar National Grid, metres). Not a real project."""
import ezdxf, math, os
D=os.path.dirname(os.path.abspath(__file__)); E0,N0=215000.0,395000.0
def new(layers):
    d=ezdxf.new('R2000',setup=False); d.header['$INSUNITS']=6
    for n,c in layers: d.layers.add(n,color=c)
    return d,d.modelspace()
def text(m,s,x,y,layer,h=1.5,rot=0): m.add_text(s,height=h,rotation=rot,dxfattribs={'layer':layer,'insert':(x,y)})
def storm(rev):
    d,m=new([('SW-MANHOLE',3),('SW-PIPE',3),('SW-TEXT',7),('SW-GULLY',3)])
    b=d.blocks.new('SW_MH'); b.add_circle((0,0),1.0); b.add_line((-.7,-.7),(.7,.7)); b.add_line((-.7,.7),(.7,-.7))
    b.add_attdef('NAME',(1.4,1.0),dxfattribs={'height':1.4})
    pts=[(f'SW-MH-{i+1:02d}',E0+i*45,N0+12+(6 if i>4 else 0)) for i in range(8)]
    if rev=='B':
        pts[4]=('SW-MH-05',pts[4][1]+3,pts[4][2]); pts=pts[:7]+[('SW-MH-09',E0+7*45,N0+40)]
    for n,x,y in pts:
        r=m.add_blockref('SW_MH',(x,y),dxfattribs={'layer':'SW-MANHOLE'}); r.add_auto_attribs({'NAME':'' if n=='SW-MH-03' else n})
    text(m,'SW-MH-03',pts[2][1]+1.4,pts[2][2]+1,'SW-TEXT',1.4)
    for i in range(len(pts)-1):
        a,c=pts[i],pts[i+1]; m.add_line(a[1:],c[1:],dxfattribs={'layer':'SW-PIPE'})
        text(m,f'SW-P{i+1}',(a[1]+c[1])/2-3,(a[2]+c[2])/2+.8,'SW-TEXT',1.2)
    for i in range(7): m.add_lwpolyline([(E0+20+i*45+dx,N0+6+dy) for dx,dy in ((0,0),(1,0),(1,.6),(0,.6))],close=True,dxfattribs={'layer':'SW-GULLY'})
    d.saveas(f'{D}/SAMPLE-Storm-Water-Rev{rev}.dxf')
def water():
    d,m=new([('PW-MAIN',5),('PW-VALVE',5),('PW-HYDRANT',1),('PW-TEXT',7)])
    b=d.blocks.new('PW_VALVE'); b.add_lwpolyline([(-.9,-.6),(.9,.6),(.9,-.6),(-.9,.6)],close=True); b.add_attdef('VALVE_ID',(1.2,.9),dxfattribs={'height':1.2})
    m.add_lwpolyline([(E0-10,N0-14),(E0+150,N0-14),(E0+165,N0-20),(E0+330,N0-20)],dxfattribs={'layer':'PW-MAIN'})
    text(m,'PW-MAIN-01',E0+60,N0-13,'PW-TEXT',1.4)
    for i in range(5):
        x=E0+20+i*70; m.add_blockref('PW_VALVE',(x,N0-14 if x<E0+150 else N0-20),dxfattribs={'layer':'PW-VALVE'}).add_auto_attribs({'VALVE_ID':f'GV-{i+1:02d}'})
        m.add_circle((x+12,N0-17 if x<E0+150 else N0-23),.8,dxfattribs={'layer':'PW-HYDRANT'}); text(m,f'FH-{i+1:02d}',x+13.2,N0-18 if x<E0+150 else N0-24,'PW-TEXT',1.2)
    d.saveas(f'{D}/SAMPLE-Potable-Water-RevA.dxf')
def roads():
    d,m=new([('RD-KERB',8),('RD-CL',2),('RD-LIGHT',30),('RD-TEXT',7)])
    q=math.tan(math.pi/8)
    m.add_lwpolyline([(E0-20,N0+5),(E0+340,N0+5)],dxfattribs={'layer':'RD-KERB'})
    m.add_lwpolyline([(E0-20,N0-5,0),(E0+140,N0-5,-q),(E0+150,N0-15,0),(E0+150,N0-60,0)],format='xyb',dxfattribs={'layer':'RD-KERB'})
    m.add_lwpolyline([(E0+162,N0-60,0),(E0+162,N0-15,-q),(E0+172,N0-5,0),(E0+340,N0-5,0)],format='xyb',dxfattribs={'layer':'RD-KERB'})
    m.add_line((E0-20,N0),(E0+340,N0),dxfattribs={'layer':'RD-CL'}); m.add_line((E0+156,N0),(E0+156,N0-60),dxfattribs={'layer':'RD-CL'})
    text(m,'SAMPLE ROAD 1',E0+60,N0+1,'RD-TEXT',2.5)
    b=d.blocks.new('LIGHT_POLE'); b.add_circle((0,0),.4); b.add_line((0,0),(0,-2.5)); b.add_attdef('POLE_NO',(.8,.4),dxfattribs={'height':1})
    for i in range(9): m.add_blockref('LIGHT_POLE',(E0+i*38,N0+7.5),dxfattribs={'layer':'RD-LIGHT'}).add_auto_attribs({'POLE_NO':f'LP-{i+1:02d}'})
    d.saveas(f'{D}/SAMPLE-Roads-RevA.dxf')
storm('A');storm('B');water();roads()
