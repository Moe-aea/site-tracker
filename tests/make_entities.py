import ezdxf, json, os
from ezdxf import bbox
D=os.path.dirname(os.path.abspath(__file__)); d=ezdxf.new('R2010'); m=d.modelspace(); X=(0,0,-1)
b=d.blocks.new('IN',base_point=(1,1)); b.add_circle((3,2),2); b.add_lwpolyline([(0,0,.5),(6,0,0)],format='xyb'); o=d.blocks.new('OUT'); o.add_blockref('IN',(4,4),dxfattribs={'rotation':30,'xscale':2,'yscale':2}); o.add_line((0,0),(9,1))
es=[m.add_arc((5,5),3,300,80),m.add_arc((5,5),3,20,80,dxfattribs={'extrusion':X}),m.add_circle((8,8),2,dxfattribs={'extrusion':X}),m.add_ellipse((10,10),(4,2),.4,.3,4),m.add_ellipse((10,10),(4,2),.4),
 m.add_lwpolyline([(0,0,1),(10,0,-.3),(10,10,.2)],format='xyb',close=True),m.add_polyline2d([(0,0,0,0,.7),(5,5,0,0,0)],format='xyseb'),m.add_polyline3d([(0,0,1),(5,5,2),(9,1,3)]),
 m.add_open_spline([(0,0),(3,6),(6,-4),(9,5),(12,0)]),m.add_blockref('OUT',(50,60),dxfattribs={'rotation':45,'xscale':-1.5,'yscale':1.5}),m.add_blockref('OUT',(50,60),dxfattribs={'rotation':20,'extrusion':X}),m.add_blockref('IN',(0,0),dxfattribs={'column_count':3,'row_count':2,'column_spacing':10,'row_spacing':8,'rotation':15})]
h=m.add_hatch(); h.paths.add_polyline_path([(0,0),(1,0),(1,1)]); m.add_text('غرفة تفتيش'); m.add_mtext(r'{\fArial|b0;Line one}\Ptwo')
for x0 in (0,40):  # number labels kept apart from their symbols, as many as-builts do
    y=100; c=(x0,y); hh=m.add_hatch(dxfattribs={'layer':'X_SW_MH'}); hh.set_solid_fill(); hh.paths.add_edge_path().add_arc(c,.85,0,360)
    n=f'U{x0}'; q=d.blocks.new(n); q.add_point((0,0)); q.add_leader([(0,0),(5,5)]); q.add_attdef('MH-NO',(5,5)); q.add_attdef('IL',(5,3))
    m.add_blockref(n,c,dxfattribs={'layer':'X_SW_ATT'}).add_auto_attribs({'MH-NO':f'MH/{x0}','IL':'IL: 1.500'})
gb=d.blocks.new('SINGLE GULLY',base_point=(0,0)); gb.add_lwpolyline([(9000,9000),(9001,9000),(9001,9001),(9000,9001)],close=True)
m.add_blockref('SINGLE GULLY',(20-9000.5,103-9000.5),dxfattribs={'layer':'X_SW_GL'})
q=d.blocks.new('U99'); q.add_point((0,0)); q.add_attdef('G-NO',(1,1)); m.add_blockref('U99',(20,103),dxfattribs={'layer':'X_SW_ATT'}).add_auto_attribs({'G-NO':'G/20'})
m.add_lwpolyline([(0,100),(40,100)],dxfattribs={'layer':'X_SW'}); m.add_lwpolyline([(20,103),(20,100)],dxfattribs={'layer':'X_SW_GC'})
for s,o in (('LINE MH/0',4.2),('300Ø (HDPE)',2.4),('L=40.000m',-2.2)): m.add_text(s,height=1.2,dxfattribs={'layer':'X_SW_T'}).set_placement((20,100+o),align=__import__('ezdxf').enums.TextEntityAlignment.CENTER)
m.add_text('L=33.000m',height=1.2,dxfattribs={'layer':'X_SW_T'}).set_placement((20,140),align=__import__('ezdxf').enums.TextEntityAlignment.CENTER)
r=[]
for e in es:
    x=bbox.extents([e] if e.dxftype()!='INSERT' or e.mcount==1 else list(e.multi_insert()),fast=False); r.append(dict(h=e.dxf.handle,t=e.dxftype(),b=[x.extmin.x,x.extmin.y,x.extmax.x,x.extmax.y]))
d.saveas(D+'/entities.dxf'); json.dump(r,open(D+'/entities.json','w'))
